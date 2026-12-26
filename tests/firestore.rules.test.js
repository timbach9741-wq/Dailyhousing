// Firestore 규칙 테스트 (에뮬레이터 전용) — 실행: npm run test:partner
import { test, before, beforeEach, after, describe } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection } from 'firebase/firestore';

let env;
const PARTNER = '@partner.dailyhousing.com';

before(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-dailyhousing-rules',
        firestore: { rules: readFileSync(process.env.RULES_FILE || 'firestore.rules', 'utf8') }
    });
});
after(() => env?.cleanup());

beforeEach(async () => {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        const seed = {
            'consultations/c1': { name: '고객', phone: '010-0000-0000', status: 'REQUESTED' },
            'orders/o1': { uid: 'victim', customer: '고객', isGuest: false },
            'users/victim': { uid: 'victim', role: 'individual', approved: true, phoneNumber: '010' },
            'users/normal': { uid: 'normal', role: 'individual', approved: true, phoneNumber: '010' },
            // 기존 규칙의 허점으로 role을 admin으로 바꿔 둔 가입자를 가정
            'users/selfadmin': { uid: 'selfadmin', role: 'admin', approved: true },
            'purchaseOrders/p1': { total: 1 },
            'external_orders/e1': { total: 1 },
            'admin_action_logs/a1': { action: 'x' },
            'inventory/i1': { stock: 10 },
            'inventory_logs/l1': { userId: 'admin1', incoming: 1 },
            'products/pr1': { price: 1 },
            'site_config/homepage': { contact: { phone: '010' } },
            'partner_users/admin1': { name: '관리자 1', role: 'admin' },
            'partner_activity_logs/g1': { userId: 'admin1', details: 'x' },
            'partners/padmin': { loginId: 'admin1', name: '관리자 1', role: 'admin', active: true },
            'partners/pedit': { loginId: 'edit1', name: '수정 직원', role: 'staff', active: true, canEditInventory: true },
            'partners/pview': { loginId: 'view1', name: '조회 직원', role: 'staff', active: true, canEditInventory: false },
            'partners/pinactive': { loginId: 'old1', name: '비활성', role: 'admin', active: false, canEditInventory: true }
        };
        for (const [path, data] of Object.entries(seed)) await setDoc(doc(db, path), data);
    });
});

const as = (uid, token = {}) => env.authenticatedContext(uid, token).firestore();
const outsiders = {
    '비로그인': () => env.unauthenticatedContext().firestore(),
    '일반 가입자': () => as('normal', { email: 'normal@naver.com', email_verified: true }),
    '가짜 @partner 가입자': () => as('fake', { email: 'fake' + PARTNER, email_verified: true }),
    'role을 admin으로 바꾼 가입자': () => as('selfadmin', { email: 'self@naver.com' }),
    '비활성 파트너': () => as('pinactive', { email: 'old1' + PARTNER }),
    '삭제된 직원(로그인 토큰만 남음)': () => as('premoved', { email: 'removed1' + PARTNER })
};
const readProtected = {
    consultations: 'c1', orders: 'o1', users: 'victim', purchaseOrders: 'p1', external_orders: 'e1',
    admin_action_logs: 'a1', inventory_logs: 'l1', partner_users: 'admin1', partners: 'padmin', partner_activity_logs: 'g1'
};
const writeProtected = { ...readProtected, inventory: 'i1', products: 'pr1', site_config: 'homepage' };

for (const [who, db] of Object.entries(outsiders)) {
    describe(who, () => {
        for (const [col, id] of Object.entries(readProtected)) {
            test(`${col} 읽기·목록 차단`, async () => {
                await assertFails(getDoc(doc(db(), col, id)));
                await assertFails(getDocs(collection(db(), col)));
            });
        }
        for (const [col, id] of Object.entries(writeProtected)) {
            test(`${col} 수정·삭제 차단`, async () => {
                await assertFails(updateDoc(doc(db(), col, id), { hacked: true }));
                await assertFails(deleteDoc(doc(db(), col, id)));
            });
            // 상담 신청과 본인 주문·회원 문서 생성은 원래 허용되는 기능이라 제외
            if (!['consultations', 'orders', 'users'].includes(col)) {
                test(`${col} 추가 차단`, () => assertFails(setDoc(doc(db(), col, 'new'), { userId: 'admin1', stock: 1 })));
            }
        }
        test('공개 데이터(재고 수량·상품·사이트 설정)는 읽을 수 있음', async () => {
            for (const p of ['inventory/i1', 'products/pr1', 'site_config/homepage']) await assertSucceeds(getDoc(doc(db(), p)));
        });
        test('상담 신청은 할 수 있음', () => assertSucceeds(addDoc(collection(db(), 'consultations'), { name: '홍길동', phone: '010-1111-2222' })));
    });
}

describe('스스로 권한 올리기', () => {
    const me = () => outsiders['일반 가입자']();
    test('본인을 partners에 등록 불가', () => assertFails(setDoc(doc(me(), 'partners', 'normal'), { loginId: 'x', role: 'admin', active: true })));
    test('본인을 admins에 등록 불가', () => assertFails(setDoc(doc(me(), 'admins', 'normal'), { ok: true })));
    for (const [k, v] of Object.entries({ role: 'admin', approved: false, banned: false, uid: 'victim' })) {
        test(`본인 users 문서의 ${k} 변경 불가`, () => assertFails(updateDoc(doc(me(), 'users', 'normal'), { [k]: v })));
    }
    test('본인 연락처 변경은 가능', () => assertSucceeds(updateDoc(doc(me(), 'users', 'normal'), { phoneNumber: '011' })));
    const signup = (uid, extra) => setDoc(doc(as(uid, { email: 'n@n.n' }), 'users', uid), { uid, email: 'n@n.n', displayName: 'n', role: 'individual', businessInfo: null, phoneNumber: '', approved: true, ...extra });
    test('회원가입은 정상 동작', () => assertSucceeds(signup('new1', {})));
    test('role=admin으로 가입 불가', () => assertFails(signup('new2', { role: 'admin' })));
    test('role=business로 가입 불가', () => assertFails(signup('new3', { role: 'business' })));
    const guest = (extra) => setDoc(doc(env.unauthenticatedContext().firestore(), 'users', 'guest_1_ab'), { displayName: '비회원', phone: '010', isGuest: true, role: 'guest', ...extra }, { merge: true });
    test('비회원 주문자 등록은 정상 동작', () => assertSucceeds(guest({})));
    test('비회원 문서에 role=admin 불가', () => assertFails(guest({ role: 'admin' })));
    test('파트너도 본인 권한 변경 불가', () => assertFails(updateDoc(doc(as('pview', {}), 'partners', 'pview'), { canEditInventory: true })));
    test('파트너 관리자도 partners 직접 수정 불가(서버만 가능)', () => assertFails(updateDoc(doc(as('padmin', {}), 'partners', 'pview'), { role: 'admin' })));
});

describe('정상 파트너', () => {
    const p = { admin: () => as('padmin', { email: 'admin1' + PARTNER }), edit: () => as('pedit', { email: 'edit1' + PARTNER }), view: () => as('pview', { email: 'view1' + PARTNER }) };
    const invWrite = (db) => setDoc(doc(db, 'inventory', 'i1'), { stock: 5, salesStatus: '판매중' }, { merge: true });
    for (const k of ['admin', 'edit', 'view']) {
        const uid = 'p' + k;
        test(`${k}: 본인 권한·입출고 기록 조회 가능`, async () => {
            await assertSucceeds(getDoc(doc(p[k](), 'partners', uid)));
            await assertSucceeds(getDocs(collection(p[k](), 'inventory_logs')));
        });
        test(`${k}: 고객·관리자 데이터는 차단`, async () => {
            for (const [c, id] of Object.entries({ consultations: 'c1', orders: 'o1', users: 'victim', purchaseOrders: 'p1', external_orders: 'e1', admin_action_logs: 'a1' })) await assertFails(getDoc(doc(p[k](), c, id)));
        });
    }
    for (const k of ['admin', 'edit']) test(`${k}: 재고 수정·기록 추가 가능`, async () => {
        await assertSucceeds(invWrite(p[k]()));
        await assertSucceeds(setDoc(doc(p[k](), 'inventory_logs', 'n1'), { userId: 'x', incoming: 1 }));
    });
    test('view: 재고 수정·기록 추가 차단', async () => {
        await assertFails(invWrite(p.view()));
        await assertFails(setDoc(doc(p.view(), 'inventory_logs', 'n1'), { incoming: 1 }));
    });
    test('입출고 기록 위변조(수정·삭제) 차단', async () => {
        await assertFails(updateDoc(doc(p.admin(), 'inventory_logs', 'l1'), { incoming: 9 }));
        await assertFails(deleteDoc(doc(p.admin(), 'inventory_logs', 'l1')));
    });
    test('직원 목록·활동 기록은 최고관리자만 조회', async () => {
        for (const c of ['partners', 'partner_activity_logs']) {
            await assertSucceeds(getDocs(collection(p.admin(), c)));
            await assertFails(getDocs(collection(p.edit(), c)));
        }
    });
    test('활동 기록은 본인 아이디로만 추가', async () => {
        await assertSucceeds(addDoc(collection(p.view(), 'partner_activity_logs'), { userId: 'view1', actionType: 'LOGIN' }));
        await assertFails(addDoc(collection(p.view(), 'partner_activity_logs'), { userId: 'admin1', actionType: 'LOGIN' }));
    });
    test('목록에서 빠지면 즉시 차단', async () => {
        const db = p.edit();
        await assertSucceeds(invWrite(db));
        await env.withSecurityRulesDisabled((c) => deleteDoc(doc(c.firestore(), 'partners', 'pedit')));
        await assertFails(invWrite(db));
        await assertFails(getDocs(collection(db, 'inventory_logs')));
    });
});

test('홈페이지 관리자는 모든 관리 데이터 조회·수정 가능', async () => {
    const db = as('boss', { admin: true, email: 'boss@naver.com' });
    for (const [c, id] of Object.entries(readProtected)) await assertSucceeds(getDoc(doc(db, c, id)));
    await assertSucceeds(updateDoc(doc(db, 'consultations', 'c1'), { status: 'COMPLETED' }));
    await assertSucceeds(updateDoc(doc(db, 'users', 'victim'), { banned: true }));
    await assertSucceeds(updateDoc(doc(db, 'inventory', 'i1'), { stock: 3 }));
    await assertSucceeds(updateDoc(doc(db, 'products', 'pr1'), { price: 2 }));
});
