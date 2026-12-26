import { create } from 'zustand';
import { db, auth } from '../lib/firebase';
import { collection, doc, getDoc, onSnapshot } from 'firebase/firestore';

const PARTNER_ADMIN_URL = 'https://us-central1-project-dog-1-51759630-ea08b.cloudfunctions.net/partnerAdmin';

// 서버가 관리하는 파트너 목록에서 본인 권한 조회 (없거나 비활성이면 null)
export const fetchPartner = async (uid) => {
    const snap = await getDoc(doc(db, 'partners', uid));
    return snap.exists() && snap.data().active ? snap.data() : null;
};

// 계정 생성·삭제·권한 변경은 모두 서버 함수가 권한을 확인한 뒤 처리
const callPartnerAdmin = async (action, payload) => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error('로그인이 만료되었습니다. 다시 로그인해주세요.');
    const res = await fetch(PARTNER_ADMIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ action, ...payload })
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok || !result.success) throw new Error(result.error || '서버 처리 중 오류가 발생했습니다.');
    return result;
};

export const usePartnerUserStore = create((set) => {
    const run = async (action, payload) => {
        try {
            await callPartnerAdmin(action, payload);
            set({ error: null });
            return true;
        } catch (error) {
            console.error(`파트너 계정 처리 실패(${action}):`, error);
            set({ error: error.message });
            return false;
        }
    };

    return {
        users: [],
        error: null,
        isLoaded: false,

        // 파트너 목록 실시간 구독 (파트너 관리자만 조회 가능)
        initPartnerUsers: () => onSnapshot(collection(db, 'partners'), (snapshot) => {
            set({
                users: snapshot.docs.map(d => ({ ...d.data(), uid: d.id, id: d.data().loginId })),
                isLoaded: true,
                error: null
            });
        }, (error) => {
            console.error('Partner Users Snapshot Error:', error);
            set({ error: '직원 목록을 불러오지 못했습니다.' });
        }),

        // 아래 함수들은 성공하면 true, 실패하면 false를 반환하고 error에 사유를 남김
        addUser: ({ id, name, password, canEditInventory }) =>
            run('create', { loginId: id, name, password, canEditInventory: !!canEditInventory }),
        removeUser: (uid) => run('remove', { uid }),
        setCanEditInventory: (uid, canEditInventory) => run('setCanEdit', { uid, canEditInventory }),
        updatePassword: (uid, password) => run('resetPassword', { uid, password }),

        clearError: () => set({ error: null })
    };
});
