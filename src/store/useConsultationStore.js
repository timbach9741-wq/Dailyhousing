import { create } from 'zustand';
import { db } from '../lib/firebase';
import { collection, addDoc, getDocsFromServer, orderBy, query } from 'firebase/firestore';

const escapeHtml = (str) => {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
};

// 네트워크가 막히면 addDoc은 실패하지 않고 계속 대기하므로 제한 시간을 둠
const SAVE_TIMEOUT_MS = 10000;

const saveWithTimeout = (promise) => {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('저장 시간 초과')), SAVE_TIMEOUT_MS);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

export const useConsultationStore = create((set) => ({
    consultations: [],
    fetchError: null, // 목록 조회 실패 시 Firestore 오류 코드

    // 반환값: Firestore 저장 성공 여부 (true / false)
    addConsultation: async (consultation) => {
        const newItem = {
            id: `cons-${Date.now()}`,
            date: new Date().toISOString(),
            status: 'REQUESTED',
            ...consultation
        };

        // Firestore에 저장 시도
        let saved = false;
        try {
            await saveWithTimeout(addDoc(collection(db, 'consultations'), newItem));
            saved = true;
            set((state) => ({
                consultations: [newItem, ...state.consultations]
            }));
        } catch (error) {
            console.error('❌ 상담 신청 Firestore 저장 실패:', error?.code || '', error?.message);
        }

        // 텔레그램 알림 발송 (상담 신청 / 수량 문의 공통)
        try {
            const isQuantityInquiry = newItem.type === 'quantity_inquiry';
            const safeName = escapeHtml(newItem.name || '미기재');
            const safePhone = escapeHtml(newItem.phone || '미기재');
            const safeDetails = escapeHtml(newItem.details || '미기재');

            const saveWarning = saved
                ? ''
                : `🚨 [저장 실패] 관리자 페이지에 없을 수 있으니 아래 연락처로 직접 연락해 주세요.\n\n`;

            const message = saveWarning + (isQuantityInquiry
                ? `📐 [수량 문의 접수]\n\n` +
                  `👤 성함: ${safeName}\n` +
                  `📱 연락처: ${safePhone}\n` +
                  `🧱 제품정보: ${escapeHtml(newItem.productInfo || '미기재')}\n` +
                  `📝 상세내용: ${safeDetails}`
                : `💬 [상담 신청 접수]\n\n` +
                  `👤 성함: ${safeName}\n` +
                  `📱 연락처: ${safePhone}\n` +
                  `🏗️ 시공품목: ${escapeHtml(newItem.productType || '미기재')}\n` +
                  `📝 상세내용: ${safeDetails}`);

            fetch('https://us-central1-project-dog-1-51759630-ea08b.cloudfunctions.net/sendTelegramAlert', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message })
            }).catch(err => console.error('텔레그램 알림 발송 실패:', err));
        } catch (error) {
            console.warn('⚠️ 텔레그램 알림 로직 에러:', error);
        }

        return saved;
    },

    fetchConsultations: async () => {
        try {
            const q = query(collection(db, 'consultations'), orderBy('date', 'desc'));
            // getDocs는 오프라인일 때 오류 없이 빈 목록을 줄 수 있어 서버 응답을 강제
            const snap = await getDocsFromServer(q);
            const list = snap.docs.map(d => ({ firestoreId: d.id, ...d.data() }));
            set({ consultations: list, fetchError: null });
        } catch (error) {
            // 목록은 유지하되, '0건'으로 오해하지 않도록 오류를 화면에 전달
            console.error('❌ 상담 목록 조회 실패:', error?.code, error?.message);
            set({ fetchError: error?.code || 'unknown' });
        }
    }
}));
