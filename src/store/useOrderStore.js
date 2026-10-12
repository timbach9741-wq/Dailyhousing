import { create } from 'zustand';
import { db } from '../lib/firebase';
import { collection, getDocs, getDoc, doc, updateDoc, setDoc, query, orderBy, where } from 'firebase/firestore';

const escapeHtml = (str) => {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
};

export const useOrderStore = create((set, get) => ({
    orders: [],

    // 내 주문 불러오기 (유저별)
    fetchMyOrders: async (uid) => {
        try {
            const q = query(
                collection(db, 'orders'),
                where('uid', '==', uid)
            );
            const snap = await getDocs(q);
            const list = snap.docs.map(d => ({ firestoreId: d.id, ...d.data() }));
            list.sort((a, b) => new Date(b.date) - new Date(a.date));
            set({ orders: list });
        } catch (error) {
            console.warn('⚠️ fetchMyOrders - Firestore 조회 실패:', error?.message);
        }
    },

    // 비회원 주문 조회 (주문번호 + 연락처)
    fetchGuestOrder: async (orderId, phone) => {
        try {
            // 주문번호는 대문자로 생성되므로 소문자 입력도 허용
            const docRef = doc(db, 'orders', orderId.toUpperCase());
            const snap = await getDoc(docRef);
            if (!snap.exists()) return { success: false, error: '일치하는 주문 내역이 없습니다.' };

            const data = snap.data();
            // 하이픈·공백 유무와 상관없이 숫자만 비교 (주문 시 입력 형식 그대로 저장되기 때문)
            const digitsOnly = (v) => String(v || '').replace(/[^0-9]/g, '');
            if (digitsOnly(data.phone) !== digitsOnly(phone)) return { success: false, error: '일치하는 주문 내역이 없습니다.' };

            const list = [{ firestoreId: snap.id, ...data }];

            // 최신순 정렬
            list.sort((a, b) => new Date(b.date) - new Date(a.date));

            set({ orders: list });
            return { success: true };
        } catch (err) {
            console.error('❌ fetchGuestOrder - 주문 조회 실패:', err);
            return { success: false, error: '조회 중 오류가 발생했습니다.' };
        }
    },

    // 전체 주문 불러오기 (어드민용)
    fetchAllOrders: async () => {
        try {
            const q = query(collection(db, 'orders'), orderBy('date', 'desc'));
            const snap = await getDocs(q);
            return snap.docs.map(d => ({ firestoreId: d.id, ...d.data() }));
        } catch (error) {
            console.warn('⚠️ fetchAllOrders - Firestore 조회 실패:', error?.message);
            return [];
        }
    },

    addOrder: async (cartItems, totalAmount, uid, userInfo = {}, taxInvoiceInfo = null, paymentMethod = 'card') => {
        // 무통장 입금은 입금 확인 전이므로 '입금대기'로 저장 (관리자가 입금확인 버튼으로 결제완료 처리)
        const isBankTransfer = paymentMethod === 'bank_transfer';
        const isGuest = !uid || uid === 'guest';
        const guestId = isGuest ? `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}` : uid;

        const pad = (n) => String(n).padStart(2, '0');
        const now = new Date();
        const year = now.getFullYear();
        const month = pad(now.getMonth() + 1);
        const day = pad(now.getDate());
        const hours = pad(now.getHours());
        const minutes = pad(now.getMinutes());
        const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
        
        const generatedOrderId = `${year}${month}${day}-${hours}${minutes}-${randomStr}`;

        const newOrder = {
            orderId: generatedOrderId,
            date: now.toISOString(),
            status: isBankTransfer ? 'PENDING' : 'PAID',
            statusLabel: isBankTransfer ? '입금대기' : '결제완료',
            paymentMethod: isBankTransfer ? 'bank_transfer' : 'card',
            totalPrice: totalAmount,
            trackingPrefix: '배송준비',
            uid: guestId,
            phone: userInfo.phone || '',
            siteManagerPhone: userInfo.siteManagerPhone || '',
            customerPhone: userInfo.phone || '',
            receiverPhone: userInfo.phone || '',
            shippingAddress: userInfo.address || '',
            receiverName: userInfo.displayName || userInfo.name || '고객',
            unloadCondition: userInfo.unloadCondition || '',
            deliveryDate: userInfo.deliveryDate || '',
            customer: userInfo.displayName || userInfo.name || '고객',
            email: userInfo.email || '',
            isGuest: isGuest,
            taxInvoice: taxInvoiceInfo,
            items: cartItems.map(item => {
                const price = item.product?.price || item.unitPrice || 0;
                return {
                    productName: item.product?.title || item.title || '',
                    productId: item.product?.id || item.id || '',
                    category: item.product?.category || item.category || '',
                    subCategory: item.product?.subCategory || '',
                    model_id: item.product?.model_id || '',
                    packaging: item.product?.specifications?.packaging || item.product?.packaging || '',
                    option: item.option || '',
                    unitPrice: price,
                    sellingPrice: item.product?.sellingPrice || item.sellingPrice || 0,
                    totalPrice: price * item.qty,
                    qty: item.qty,
                    imageUrl: item.product?.imageUrl || item.imageUrl || '',
                    vendor_info: { email: 'admin@dailyhousing.com' }
                };
            }),
            delivery: { company: '-', trackingNumber: '-' }
        };

        // Firestore 저장 시도
        try {
            await setDoc(doc(db, 'orders', generatedOrderId), newOrder);
            newOrder.firestoreId = generatedOrderId;
        } catch (error) {
            console.warn('⚠️ addOrder - Firestore 저장 실패, 로컬에만 저장합니다:', error?.message);
        }

        // 비회원일 경우 users 컬렉션에도 자동 등록 (회원관리에서 조회 가능)
        if (isGuest && (userInfo.phone || userInfo.name)) {
            try {
                await setDoc(doc(db, 'users', guestId), {
                    displayName: userInfo.displayName || userInfo.name || '비회원',
                    email: userInfo.email || '',
                    phone: userInfo.phone || '',
                    address: userInfo.address || '',
                    isGuest: true,
                    role: 'guest',
                    createdAt: new Date().toISOString(),
                    lastOrderDate: new Date().toISOString()
                }, { merge: true });
            } catch (error) {
                console.warn('⚠️ addOrder - 비회원 사용자 등록 실패:', error?.message);
            }
        }

        set({ orders: [newOrder, ...get().orders] });

        // 텔레그램 알림 발송 (백그라운드 비동기 처리)
        try {
            const safeDisplayName = escapeHtml(userInfo.displayName || userInfo.name || '비회원');
            const safePhone = escapeHtml(userInfo.phone || '미기재');
            const safeAddress = escapeHtml(userInfo.address || '미기재');
            const safeProducts = newOrder.items.map(item => `- ${escapeHtml(item.productName)} (${item.qty}개)`).join('\n');

            const message = `🔔 [새로운 주문 접수]\n\n` +
                `📦 주문번호: ${generatedOrderId}\n` +
                `👤 주문자: ${safeDisplayName}\n` +
                `📱 연락처: ${safePhone}\n` +
                `💰 총 금액: ${totalAmount.toLocaleString()}원\n` +
                `🚚 배송지: ${safeAddress}\n\n` +
                `🛒 주문상품:\n${safeProducts}`;

            fetch('https://us-central1-project-dog-1-51759630-ea08b.cloudfunctions.net/sendTelegramAlert', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message })
            }).catch(err => console.error('텔레그램 알림 발송 실패:', err));

        } catch (error) {
            console.warn('⚠️ 텔레그램 알림 로직 에러:', error);
        }

        return newOrder.orderId;
    },

    cancelOrder: async (orderId) => {
        try {
            await updateDoc(doc(db, 'orders', orderId), {
                status: 'CANCELED',
                statusLabel: '주문취소'
            });
        } catch (error) {
            console.warn('⚠️ cancelOrder - Firestore 업데이트 실패:', error?.message);
        }
        
        set({
            orders: get().orders.map(o =>
                o.orderId === orderId
                    ? { ...o, status: 'CANCELED', statusLabel: '주문취소' }
                    : o
            )
        });
    }
}));
