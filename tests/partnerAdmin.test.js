// partnerAdmin / adminCreateUser 함수 테스트 (에뮬레이터 전용) — 실행: npm run test:partner
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const PROJECT = 'demo-dailyhousing';
assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, '에뮬레이터에서만 실행할 수 있습니다.');
const admin = createRequire(new URL('../functions/package.json', import.meta.url))('firebase-admin');
admin.initializeApp({ projectId: PROJECT });
const auth = admin.auth(), db = admin.firestore();
const EMAIL = '@partner.dailyhousing.com', PW = 'test-password-1';

const signIn = async (email, password = PW) => {
    const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true })
    });
    return (await r.json()).idToken;
};
const call = async (fn, token, body, method = 'POST') => {
    const r = await fetch(`http://127.0.0.1:5001/${PROJECT}/us-central1/${fn}`, {
        method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        ...(method === 'POST' && { body: JSON.stringify(body) })
    });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
};
const t = {}, uid = {};

before(async () => {
    const mk = async (k, email, partner, claims) => {
        uid[k] = (await auth.createUser({ email, password: PW })).uid;
        if (claims) await auth.setCustomUserClaims(uid[k], claims);
        if (partner) await db.doc(`partners/${uid[k]}`).set({ active: true, name: k, ...partner });
        t[k] = await signIn(email);
    };
    await mk('padmin', 'admin1' + EMAIL, { loginId: 'admin1', role: 'admin' });
    await mk('padmin2', 'admin2' + EMAIL, { loginId: 'admin2', role: 'admin' });
    await mk('staff', 'staff1' + EMAIL, { loginId: 'staff1', role: 'staff', canEditInventory: true });
    await mk('fake', 'fake' + EMAIL);
    await mk('selfadmin', 'self@naver.com');
    await db.doc(`users/${uid.selfadmin}`).set({ uid: uid.selfadmin, role: 'admin' });
    await mk('boss', 'boss@naver.com', null, { admin: true });
});
const newUser = { action: 'create', loginId: 'New1', name: '새 직원', password: PW };

test('권한 없는 호출은 모두 거부', async () => {
    assert.equal((await call('partnerAdmin', null, newUser)).status, 401);
    assert.equal((await call('partnerAdmin', 'bad.token', newUser)).status, 401);
    for (const k of ['fake', 'selfadmin', 'staff']) assert.equal((await call('partnerAdmin', t[k], newUser)).status, 403, k);
    assert.equal((await call('partnerAdmin', t.padmin, null, 'GET')).status, 405);
});
test('직원 생성 → 권한 변경 → 비밀번호 재설정 → 삭제', async () => {
    const made = await call('partnerAdmin', t.padmin, { ...newUser, role: 'admin' });
    assert.equal(made.status, 200, made.error);
    let d = (await db.doc(`partners/${made.uid}`).get()).data();
    assert.deepEqual([d.loginId, d.role, d.active, d.canEditInventory], ['new1', 'staff', true, false]); // role 지정은 무시됨
    assert.ok(await signIn('new1' + EMAIL));
    assert.equal((await call('partnerAdmin', t.padmin, newUser)).status, 400); // 중복
    assert.equal((await call('partnerAdmin', t.padmin, { action: 'setCanEdit', uid: made.uid, canEditInventory: true })).status, 200);
    assert.equal((await db.doc(`partners/${made.uid}`).get()).data().canEditInventory, true);
    assert.equal((await call('partnerAdmin', t.padmin, { action: 'resetPassword', uid: made.uid, password: 'changed-pass-9' })).status, 200);
    assert.ok(await signIn('new1' + EMAIL, 'changed-pass-9'));
    assert.equal(await signIn('new1' + EMAIL), undefined);
    assert.equal((await call('partnerAdmin', t.padmin, { action: 'remove', uid: made.uid })).status, 200);
    assert.equal((await db.doc(`partners/${made.uid}`).get()).exists, false);
    assert.equal(await signIn('new1' + EMAIL, 'changed-pass-9'), undefined);
});
test('잘못된 요청과 최고관리자 보호', async () => {
    const bad = [{ ...newUser, password: 'short' }, { ...newUser, loginId: 'a/b' }, { ...newUser, name: '' }, { action: 'remove', uid: uid.padmin2 },
        { action: 'setCanEdit', uid: uid.padmin2, canEditInventory: false }, { action: 'remove', uid: 'a/b' }, { action: 'nope', uid: uid.staff }];
    for (const b of bad) assert.equal((await call('partnerAdmin', t.padmin, b)).status, 400, JSON.stringify(b));
    // 파트너 목록 밖의 일반 회원 계정은 건드릴 수 없음
    assert.equal((await call('partnerAdmin', t.padmin, { action: 'resetPassword', uid: uid.boss, password: 'changed-pass-9' })).status, 404);
    assert.equal((await call('partnerAdmin', t.padmin, { action: 'resetPassword', uid: uid.padmin2, password: 'changed-pass-9' })).status, 403);
    assert.equal((await call('partnerAdmin', t.boss, { action: 'resetPassword', uid: uid.padmin2, password: 'changed-pass-9' })).status, 200);
});
test('비활성화된 파트너 관리자는 거부', async () => {
    await db.doc(`partners/${uid.padmin}`).update({ active: false });
    assert.equal((await call('partnerAdmin', t.padmin, { ...newUser, loginId: 'new2' })).status, 403);
});
test('adminCreateUser: users.role=admin은 거부, custom claim 관리자만 허용', async () => {
    const biz = { email: 'biz@test.kr', password: PW, displayName: '사업자', companyName: '회사', registrationNumber: '123' };
    assert.equal((await call('adminCreateUser', t.selfadmin, biz)).status, 403);
    assert.equal((await call('adminCreateUser', t.boss, biz)).status, 200);
});
