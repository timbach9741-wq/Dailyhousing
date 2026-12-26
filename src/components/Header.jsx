import { Link, useNavigate } from 'react-router-dom';
import { useCartStore } from '../store/useCartStore';
import { logout } from '../services/authService';
import { useAuthStore } from '../store/useAuthStore';
import { useProductStore } from '../store/useProductStore';
import { HIDDEN_BRANDS, isVisibleProduct } from '../config/hiddenBrands';
import { useState, useRef, useEffect, useMemo } from 'react';

// 브랜드별 공식 로고 (신규 브랜드 추가 시 여기만 채우면 드롭다운에 자동 노출)
const BRAND_LOGOS = {
    '구정마루': '/assets/brand-logos/kujungmaru-logo.svg',
    '동화마루': '/assets/brand-logos/donghwamaru-logo.svg',
    '한솔마루': '/assets/brand-logos/hansolmaru-logo.png',
    '노바마루': '/assets/brand-logos/novamaru-logo.png',
};

const getSiteContact = () => {
    try {
        const d = JSON.parse(localStorage.getItem('homepage_cms_content') || '{}');
        return d.contact || {};
    } catch (error) { console.warn('⚠️ getSiteContact - localStorage 파싱 실패:', error); return {}; }
};

function Header() {

    const { isAuthenticated, user } = useAuthStore();
    const navigate = useNavigate();
    const allProducts = useProductStore((state) => state.products);
    const products = useMemo(() => allProducts.filter(isVisibleProduct), [allProducts]);
    const initProducts = useProductStore((state) => state.initProducts);
    const [dropdownSearch, setDropdownSearch] = useState('');
    const cartCount = useCartStore((state) => state.items.length);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [productDropdown, setProductDropdown] = useState(false);
    const [contact, setContact] = useState(getSiteContact());

    useEffect(() => {
        const handleCmsUpdate = () => {
            setContact(getSiteContact());
        };
        window.addEventListener('cmsUpdated', handleCmsUpdate);
        window.addEventListener('storage', handleCmsUpdate);
        return () => {
            window.removeEventListener('cmsUpdated', handleCmsUpdate);
            window.removeEventListener('storage', handleCmsUpdate);
        };
    }, []);

    useEffect(() => {
        initProducts();
    }, [initProducts]);

    // 브랜드별 카테고리 그룹: 상품 데이터에서 자동으로 뽑아옴 (신규 브랜드 추가 시 코드 수정 불필요)
    // 카테고리가 2개 이상인 브랜드(LX Z:IN)는 하위 목록으로, 1개뿐인 브랜드(구정마루 등)는 브랜드명 클릭 시 바로 이동
    const categoryLabels = { residential: '주거용 바닥재', commercial: '상업용 바닥재' };
    const categoryOrder = ['residential', 'commercial'];
    const brandGroups = useMemo(() => {
        const map = new Map();
        products.forEach(p => {
            if (!p.brand || !p.categoryId) return;
            if (!map.has(p.brand)) map.set(p.brand, new Set());
            map.get(p.brand).add(p.categoryId);
        });
        return Array.from(map.entries()).map(([brand, catSet]) => ({
            brand,
            categories: Array.from(catSet).sort((a, b) => categoryOrder.indexOf(a) - categoryOrder.indexOf(b)),
        }));
    }, [products]);

    // 상품 데이터는 아직 없지만 이름만 미리 노출해두는 브랜드 (실제 상품 등록 후 자동으로 사라짐)
    const UPCOMING_BRANDS = ['동화마루', '한솔마루', '노바마루'];
    const upcomingBrands = useMemo(() => (
        UPCOMING_BRANDS.filter(b => !HIDDEN_BRANDS.includes(b) && !brandGroups.some(g => g.brand === b))
    ), [brandGroups]);

    // 검색 상태 및 Refs
    const [searchQuery, setSearchQuery] = useState('');
    const [showSearch, setShowSearch] = useState(false);
    const searchRef = useRef(null);
    const mobileSearchRef = useRef(null);

    // 검색 결과 (제품명 + 모델 코드 + 서브카테고리) - useMemo로 전환하여 성능 최적화
    const searchResults = useMemo(() => {
        if (searchQuery.trim().length < 1) return [];
        const q = searchQuery.trim().toLowerCase();
        return products.filter(p => {
            const title = (p.title || '').toLowerCase();
            const modelId = (p.model_id || '').toLowerCase();
            const subtitle = (p.subtitle || '').toLowerCase();
            const subCat = (p.subCategory || '').toLowerCase();
            return title.includes(q) || modelId.includes(q) || subtitle.includes(q) || subCat.includes(q);
        }).slice(0, 8);
    }, [searchQuery, products]);

    // 검색 드롭다운 노출 여부는 검색어가 있을 때만
    const handleSearchChange = (e) => {
        const value = e.target.value;
        setSearchQuery(value);
        if (value.trim().length > 0) {
            setShowSearch(true);
        } else {
            setShowSearch(false);
        }
    };

    // 외부 클릭 시 검색 드롭다운 닫기
    useEffect(() => {
        const handleClickOutside = (e) => {
            let isOutside = true;
            if (searchRef.current && searchRef.current.contains(e.target)) isOutside = false;
            if (mobileSearchRef.current && mobileSearchRef.current.contains(e.target)) isOutside = false;

            if (isOutside) {
                setShowSearch(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // 검색 결과 클릭
    const handleSelectProduct = (product) => {
        setSearchQuery('');
        setShowSearch(false);
        navigate(`/product/${product.id}`);
    };

    // Enter 키로 첫 번째 결과로 이동
    const handleSearchKeyDown = (e) => {
        if (e.key === 'Enter' && searchResults.length > 0) {
            handleSelectProduct(searchResults[0]);
        }
    };

    // 검색어 하이라이트
    const highlightMatch = (text, query) => {
        if (!query.trim() || !text) return text;
        const idx = text.toLowerCase().indexOf(query.toLowerCase());
        if (idx === -1) return text;
        return (
            <>
                {text.slice(0, idx)}
                <span className="text-[#d4a853] font-bold">{text.slice(idx, idx + query.length)}</span>
                {text.slice(idx + query.length)}
            </>
        );
    };

    return (
        <header className="sticky top-0 z-50 w-full print:hidden">
            {/* Top Utility Bar */}
            <div className="bg-[#f8f9fa] border-b border-slate-200 text-slate-600 text-[13px] font-medium">
                <div className="w-full px-4 sm:px-6 lg:px-12 flex items-center justify-between py-2">
                    <div className="flex items-center gap-6">
                        <span className="flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[14px] text-[#d4a853]">call</span>
                            {contact.phone || '010-2246-9509'}
                        </span>
                        <span className="hidden sm:flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[14px] text-[#d4a853]">schedule</span>
                            {contact.hours || '평일 09:00 – 18:00'}
                        </span>
                    </div>
                    <div className="flex items-center gap-4">
                        <span className="hidden md:inline hover:text-slate-900 transition-colors cursor-pointer text-slate-500 font-bold">LX Z:IN 공식 유통 파트너</span>
                    </div>
                </div>
            </div>

            {/* Main Navigation */}
            <nav className="bg-white shadow-sm border-b border-slate-100">
                <div className="w-full px-4 sm:px-6 lg:px-12 flex items-center justify-between py-3">
                    {/* Logo */}
                    <Link to="/" className="flex items-center gap-3.5 group">
                        <img src="/assets/images/daily_housing_icon.svg" alt="데일리하우징 로고" className="h-12 w-12 sm:h-14 sm:w-14" />
                        <div className="flex flex-col justify-center">
                            <h1 className="text-[20px] sm:text-[24px] font-extrabold tracking-tight leading-none">
                                <span className="text-[#002D5A]">데일리</span><span className="text-[#BFA169]">하우징</span>
                            </h1>
                            <span className="text-[11px] sm:text-[12px] font-bold tracking-wide text-slate-500 mt-1">B2B 바닥재 & 건축자재 유통 전문</span>
                        </div>
                    </Link>

                    {/* Desktop Nav Links */}
                    <div className="hidden lg:flex items-center gap-2">
                        <Link to="/" className="px-5 py-2.5 text-[18px] font-bold text-slate-700 hover:text-[#d4a853] hover:bg-slate-50 rounded-lg transition-all">홈</Link>

                        {/* Products Dropdown (Desktop - CSS Hover) */}
                        <div className="relative group py-2">
                            <span
                                className="px-5 py-2.5 text-[18px] font-bold text-slate-700 group-hover:text-[#d4a853] group-hover:bg-slate-50 rounded-lg transition-all flex items-center gap-1 cursor-pointer"
                            >
                                제품
                                <span className={`material-symbols-outlined text-[20px] transition-transform group-hover:rotate-180 group-hover:text-[#d4a853]`}>expand_more</span>
                            </span>

                            {/* Dropdown Menu */}
                            <div className="absolute top-full left-0 w-[360px] bg-white rounded-2xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.1)] border border-slate-100 p-4 z-50 invisible opacity-0 translate-y-2 group-hover:visible group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-300 pointer-events-none group-hover:pointer-events-auto">

                                {/* Dropdown Search Form */}
                                <form
                                    className="mb-3 relative"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        if (dropdownSearch.trim().length > 0) {
                                            setSearchQuery(dropdownSearch);
                                            setShowSearch(true);
                                            setDropdownSearch('');
                                            // Close mobile menu if open
                                            setMobileOpen(false);
                                        }
                                    }}
                                >
                                    <input
                                        type="text"
                                        placeholder="제품명 검색..."
                                        value={dropdownSearch}
                                        onChange={(e) => setDropdownSearch(e.target.value)}
                                        className="w-full pl-3 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[14px] font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#d4a853]/30 focus:border-[#d4a853] transition-all"
                                    />
                                    <button type="submit" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#d4a853] flex items-center justify-center p-1">
                                        <span className="material-symbols-outlined text-[18px]">search</span>
                                    </button>
                                </form>

                                {/* Brand-grouped Categories List */}
                                <div className="flex flex-col">
                                    {brandGroups.map(({ brand, categories }, idx) => (
                                        <div key={brand} className={idx > 0 ? 'mt-3 pt-3 border-t border-slate-100' : ''}>
                                            {categories.length > 1 ? (
                                                <>
                                                    <div className="px-3 py-1 text-[13px] font-black text-slate-800">{brand}</div>
                                                    <div className="flex flex-col space-y-1 mt-1">
                                                        {categories.map(catId => (
                                                            <Link
                                                                key={catId}
                                                                to={`/category/${catId}?brand=${encodeURIComponent(brand)}`}
                                                                className="px-3 py-2 text-[15px] font-semibold text-slate-700 hover:text-[#d4a853] hover:bg-[#d4a853]/5 rounded-lg transition-colors border border-transparent hover:border-[#d4a853]/20"
                                                            >
                                                                {categoryLabels[catId] || catId}
                                                            </Link>
                                                        ))}
                                                    </div>
                                                </>
                                            ) : (
                                                <Link
                                                    to={`/category/${categories[0]}?brand=${encodeURIComponent(brand)}`}
                                                    className="flex items-center gap-2 px-3 py-2 text-[15px] font-black text-slate-800 hover:text-[#d4a853] hover:bg-[#d4a853]/5 rounded-lg transition-colors border border-transparent hover:border-[#d4a853]/20"
                                                >
                                                    {BRAND_LOGOS[brand] && (
                                                        <img src={BRAND_LOGOS[brand]} alt="" className="h-4 w-4 object-contain shrink-0" />
                                                    )}
                                                    {brand}
                                                </Link>
                                            )}
                                        </div>
                                    ))}

                                    {upcomingBrands.length > 0 && (
                                        <div className="mt-3 pt-3 border-t border-slate-100 flex flex-col space-y-1">
                                            {upcomingBrands.map(brand => (
                                                <span
                                                    key={brand}
                                                    className="px-3 py-2 text-[15px] font-black text-slate-400 rounded-lg flex items-center justify-between cursor-default select-none"
                                                >
                                                    {brand}
                                                    <span className="text-[10px] font-bold text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">준비중</span>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>

                        <Link to="/consultations/new" className="px-5 py-2.5 text-[18px] font-bold text-slate-700 hover:text-[#d4a853] hover:bg-slate-50 rounded-lg transition-all">시공 상담</Link>
                        <Link to="/case-studies" className="px-5 py-2.5 text-[18px] font-bold text-slate-700 hover:text-[#d4a853] hover:bg-slate-50 rounded-lg transition-all">시공 사례</Link>
                        <Link to="/inquiry" className="ml-2 px-5 py-2.5 text-[16px] lg:text-[18px] font-bold text-white bg-[#d4a853] hover:bg-[#c29643] shadow-md shadow-[#d4a853]/20 rounded-xl transition-all flex items-center gap-1.5">
                            <span className="material-symbols-outlined text-[20px]">support_agent</span>
                            현장 물량문의
                        </Link>
                    </div>

                    {/* Right Actions */}
                    <div className="flex items-center gap-3">
                        {/* Auth Links */}
                        <div className="hidden lg:flex items-center gap-3 mr-2 border-r border-slate-200 pr-4">
                            {isAuthenticated ? (
                                <div className="flex items-center gap-3">
                                    {user?.role === 'admin' && (
                                        <Link to="/admin" className="px-3 py-1.5 text-[14px] font-bold text-white bg-slate-800 hover:bg-slate-900 rounded-lg transition-all flex items-center gap-1">
                                            <span className="material-symbols-outlined text-[18px]">dashboard</span>
                                            어드민
                                        </Link>
                                    )}
                                    <Link to="/mypage" className="text-[14px] font-bold text-slate-600 hover:text-[#d4a853] transition-colors">{user?.name}님</Link>
                                    <button
                                        onClick={async () => {
                                            await logout();
                                            navigate('/login');
                                        }}
                                        className="text-[14px] font-medium text-slate-400 hover:text-red-600 transition-colors"
                                    >
                                        로그아웃
                                    </button>
                                </div>
                            ) : (
                                <>
                                    <Link to="/login" className="text-[16px] font-bold text-slate-600 hover:text-[#d4a853] transition-colors">로그인</Link>
                                    <span className="w-1.5 h-1.5 rounded-full bg-slate-300"></span>
                                    <Link to="/register" className="text-[16px] font-bold text-slate-600 hover:text-[#d4a853] transition-colors">회원가입</Link>
                                </>
                            )}
                        </div>

                        {/* Search with Live Results */}
                        <div className="hidden md:block relative" ref={searchRef}>
                            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 z-10">
                                <span className="material-symbols-outlined text-[18px] text-slate-400">search</span>
                            </div>
                            <input
                                className="w-[280px] rounded-lg bg-slate-50 border border-slate-200 py-2.5 pl-10 pr-4 text-[15px] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#d4a853] focus:ring-1 focus:ring-[#d4a853]/50 focus:bg-white transition-all font-normal"
                                placeholder="제품명 또는 코드 검색..."
                                type="text"
                                value={searchQuery}
                                onChange={handleSearchChange}
                                onFocus={() => searchQuery.trim() && setShowSearch(true)}
                                onKeyDown={handleSearchKeyDown}
                            />

                            {/* Search Results Dropdown */}
                            {showSearch && (
                                <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-50 max-h-[420px] overflow-y-auto">
                                    {searchResults.length > 0 ? (
                                        <>
                                            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100">
                                                <p className="text-[13px] font-medium text-slate-400">
                                                    <span className="font-bold text-[#d4a853]">{searchResults.length}</span>개 제품 검색됨
                                                </p>
                                            </div>
                                            {searchResults.map((product) => (
                                                <button
                                                    key={product.id}
                                                    onClick={() => handleSelectProduct(product)}
                                                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left border-b border-slate-50 last:border-0"
                                                >
                                                    {/* Thumbnail */}
                                                    <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                                                        <img
                                                            src={product.imageUrl}
                                                            alt={product.title}
                                                            className="w-full h-full object-cover"
                                                            loading="lazy"
                                                        />
                                                    </div>
                                                    {/* Info */}
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-[15px] font-semibold text-slate-800 truncate">
                                                            {highlightMatch(product.title, searchQuery)}
                                                        </p>
                                                        <div className="flex items-center gap-2 mt-0.5">
                                                            <span className="text-[13px] font-bold text-[#d4a853]">
                                                                {highlightMatch(product.model_id, searchQuery)}
                                                            </span>
                                                            <span className="text-[12px] text-slate-400">·</span>
                                                            <span className="text-[12px] text-slate-400 truncate">{product.subCategory}</span>
                                                        </div>
                                                    </div>
                                                    {/* Arrow */}
                                                    <span className="material-symbols-outlined text-[18px] text-slate-300 shrink-0">chevron_right</span>
                                                </button>
                                            ))}
                                        </>
                                    ) : (
                                        <div className="px-4 py-8 text-center">
                                            <span className="material-symbols-outlined text-[32px] text-slate-300 mb-2 block">search_off</span>
                                            <p className="text-[14px] font-medium text-slate-400">
                                                '<span className="text-slate-600">{searchQuery}</span>' 검색 결과가 없습니다
                                            </p>
                                            <p className="text-[13px] text-slate-400 mt-1">제품명 또는 모델코드로 검색해 보세요</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Cart */}
                        <button
                            onClick={() => {
                                if (!isAuthenticated) {
                                    navigate('/login', { state: { from: { pathname: '/cart' } } });
                                } else {
                                    navigate('/cart');
                                }
                            }}
                            className="relative flex h-10 w-10 items-center justify-center rounded-lg hover:bg-slate-50 transition-colors"
                        >
                            <span className="material-symbols-outlined text-[24px] text-slate-600 hover:text-[#d4a853] transition-colors">shopping_cart</span>
                            {cartCount > 0 && (
                                <span className="absolute -top-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-[#d4a853] text-[9px] font-bold text-white ring-2 ring-white">
                                    {cartCount > 99 ? '99+' : cartCount}
                                </span>
                            )}
                        </button>

                        {/* Mobile Menu Toggle */}
                        <button onClick={() => setMobileOpen(!mobileOpen)} className="lg:hidden flex h-10 w-10 items-center justify-center rounded-lg hover:bg-slate-50 transition-colors border border-slate-200">
                            <span className="material-symbols-outlined text-[24px] text-slate-600">{mobileOpen ? 'close' : 'menu'}</span>
                        </button>
                    </div>
                </div>

                {/* Mobile Menu */}
                {mobileOpen && (
                    <div className="lg:hidden bg-white border-t border-slate-100 p-4 space-y-1 shadow-lg max-h-[85vh] overflow-y-auto">
                        {/* Mobile Search */}
                        <div className="relative mb-4" ref={mobileSearchRef}>
                            <div className="relative">
                                <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 z-10">
                                    <span className="material-symbols-outlined text-[18px] text-slate-400">search</span>
                                </div>
                                <input
                                    className="w-full rounded-lg bg-slate-50 border border-slate-200 py-2.5 pl-10 pr-4 text-[15px] text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#d4a853] focus:ring-1 focus:ring-[#d4a853]/50 focus:bg-white transition-all font-normal"
                                    placeholder="제품명 또는 코드 검색..."
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    onFocus={() => searchQuery.trim() && setShowSearch(true)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' && searchResults.length > 0) {
                                            handleSelectProduct(searchResults[0]);
                                            setMobileOpen(false);
                                        }
                                    }}
                                />
                            </div>

                            {/* Search Results Dropdown (Mobile) */}
                            {showSearch && (
                                <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden z-[60] max-h-[300px] overflow-y-auto">
                                    {searchResults.length > 0 ? (
                                        <>
                                            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100">
                                                <p className="text-[13px] font-medium text-slate-400">
                                                    <span className="font-bold text-[#d4a853]">{searchResults.length}</span>개 제품 검색됨
                                                </p>
                                            </div>
                                            {searchResults.map((product) => (
                                                <button
                                                    key={product.id}
                                                    onClick={() => {
                                                        handleSelectProduct(product);
                                                        setMobileOpen(false);
                                                    }}
                                                    className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left border-b border-slate-50 last:border-0"
                                                >
                                                    {/* Thumbnail */}
                                                    <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                                                        <img
                                                            src={product.imageUrl}
                                                            alt={product.title}
                                                            className="w-full h-full object-cover"
                                                            loading="lazy"
                                                        />
                                                    </div>
                                                    {/* Info */}
                                                    <div className="flex-1 min-w-0">
                                                        <p className="text-[15px] font-semibold text-slate-800 truncate">
                                                            {highlightMatch(product.title, searchQuery)}
                                                        </p>
                                                        <div className="flex items-center gap-2 mt-0.5">
                                                            <span className="text-[13px] font-bold text-[#d4a853]">
                                                                {highlightMatch(product.model_id, searchQuery)}
                                                            </span>
                                                            <span className="text-[12px] text-slate-400">·</span>
                                                            <span className="text-[12px] text-slate-400 truncate">{product.subCategory}</span>
                                                        </div>
                                                    </div>
                                                    {/* Arrow */}
                                                    <span className="material-symbols-outlined text-[18px] text-slate-300 shrink-0">chevron_right</span>
                                                </button>
                                            ))}
                                        </>
                                    ) : (
                                        <div className="px-4 py-8 text-center">
                                            <span className="material-symbols-outlined text-[32px] text-slate-300 mb-2 block">search_off</span>
                                            <p className="text-[14px] font-medium text-slate-400">
                                                '<span className="text-slate-600">{searchQuery}</span>' 검색 결과가 없습니다
                                            </p>
                                            <p className="text-[13px] text-slate-400 mt-1">제품명 또는 모델코드로 검색해 보세요</p>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <Link to="/" onClick={() => setMobileOpen(false)} className="block px-4 py-3 text-[16px] font-semibold text-slate-700 hover:text-[#d4a853] hover:bg-slate-50 rounded-lg">홈</Link>

                        {/* Mobile Products Dropdown */}
                        <div>
                            <button
                                onClick={() => setProductDropdown(!productDropdown)}
                                className={`w-full text-left px-4 py-3 text-[16px] font-semibold rounded-lg flex items-center justify-between ${productDropdown ? 'text-[#d4a853]' : 'text-slate-700 hover:text-[#d4a853] hover:bg-slate-50'}`}
                            >
                                제품
                                <span className={`material-symbols-outlined text-[20px] transition-transform ${productDropdown ? 'rotate-180' : ''}`}>expand_more</span>
                            </button>

                            {productDropdown && (
                                <div className="pl-4 pr-4 py-2 space-y-2">
                                    {/* Mobile Dropdown Search */}
                                    <form
                                        className="relative mb-2"
                                        onSubmit={(e) => {
                                            e.preventDefault();
                                            if (dropdownSearch.trim().length > 0) {
                                                setSearchQuery(dropdownSearch);
                                                setShowSearch(true);
                                                setDropdownSearch('');
                                                setMobileOpen(false);
                                            }
                                        }}
                                    >
                                        <input
                                            type="text"
                                            placeholder="제품명 검색..."
                                            value={dropdownSearch}
                                            onChange={(e) => setDropdownSearch(e.target.value)}
                                            className="w-full pl-4 pr-10 py-3 bg-slate-50 border border-slate-200 rounded-lg text-[15px] font-medium text-slate-800 focus:outline-none focus:ring-2 focus:border-[#d4a853] transition-all"
                                        />
                                        <button type="submit" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#d4a853] flex items-center justify-center p-1">
                                            <span className="material-symbols-outlined text-[20px]">search</span>
                                        </button>
                                    </form>

                                    {/* Products List - Mobile (Brand-grouped) */}
                                    <div className="flex flex-col bg-slate-50 rounded-lg overflow-hidden mt-1 border border-slate-100 divide-y divide-white">
                                        {brandGroups.map(({ brand, categories }) => (
                                            categories.length > 1 ? (
                                                <div key={brand} className="py-1">
                                                    <div className="px-4 pt-2 pb-1 text-[12px] font-black text-slate-500 tracking-wide">{brand}</div>
                                                    {categories.map(catId => (
                                                        <Link
                                                            key={catId}
                                                            to={`/category/${catId}?brand=${encodeURIComponent(brand)}`}
                                                            onClick={() => setMobileOpen(false)}
                                                            className="block px-4 py-2.5 text-[15px] font-semibold text-slate-700 hover:text-[#d4a853] hover:bg-[#d4a853]/5 transition-colors"
                                                        >
                                                            {categoryLabels[catId] || catId}
                                                        </Link>
                                                    ))}
                                                </div>
                                            ) : (
                                                <Link
                                                    key={brand}
                                                    to={`/category/${categories[0]}?brand=${encodeURIComponent(brand)}`}
                                                    onClick={() => setMobileOpen(false)}
                                                    className="flex items-center gap-2 px-4 py-3 text-[15px] font-black text-slate-800 hover:text-[#d4a853] hover:bg-[#d4a853]/5 transition-colors"
                                                >
                                                    {BRAND_LOGOS[brand] && (
                                                        <img src={BRAND_LOGOS[brand]} alt="" className="h-4 w-4 object-contain shrink-0" />
                                                    )}
                                                    {brand}
                                                </Link>
                                            )
                                        ))}

                                        {upcomingBrands.map(brand => (
                                            <span
                                                key={brand}
                                                className="px-4 py-3 text-[15px] font-black text-slate-400 flex items-center justify-between select-none"
                                            >
                                                {brand}
                                                <span className="text-[10px] font-bold text-slate-400 bg-white px-2 py-0.5 rounded-full">준비중</span>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                        <Link to="/consultations/new" onClick={() => setMobileOpen(false)} className="block px-4 py-3 text-[16px] font-semibold text-slate-700 hover:text-[#d4a853] hover:bg-slate-50 rounded-lg">시공 상담</Link>
                        <Link to="/case-studies" onClick={() => setMobileOpen(false)} className="block px-4 py-3 text-[16px] font-semibold text-slate-700 hover:text-[#d4a853] hover:bg-slate-50 rounded-lg">시공 사례</Link>
                        <Link to="/inquiry" onClick={() => setMobileOpen(false)} className="mx-4 my-2 mb-4 flex items-center justify-center gap-1.5 px-4 py-3 text-[15px] font-bold text-white bg-[#d4a853] hover:bg-[#c29643] rounded-xl shadow-md shadow-[#d4a853]/20 transition-all">
                            <span className="material-symbols-outlined text-[20px]">support_agent</span>
                            현장 물량문의
                        </Link>

                        {/* Auth Links */}
                        <div className="pt-4 mt-2 border-t border-slate-100">
                            {isAuthenticated ? (
                                <div className="space-y-2">
                                    {user?.role === 'admin' && (
                                        <Link
                                            to="/admin"
                                            onClick={() => setMobileOpen(false)}
                                            className="block px-4 py-3 text-[16px] font-bold text-white bg-slate-800 hover:bg-slate-900 rounded-lg text-center flex items-center justify-center gap-2"
                                        >
                                            <span className="material-symbols-outlined text-[20px]">dashboard</span>
                                            어드민 대시보드
                                        </Link>
                                    )}
                                    <Link to="/mypage" onClick={() => setMobileOpen(false)} className="block px-4 py-3 text-[16px] font-semibold text-slate-700 bg-slate-50 hover:text-[#d4a853] rounded-lg text-center flex items-center justify-center gap-2">
                                        <span className="material-symbols-outlined text-[20px]">person</span>
                                        마이페이지 ({user?.name}님)
                                    </Link>
                                    <button
                                        onClick={async () => {
                                            await logout();
                                            setMobileOpen(false);
                                            navigate('/login');
                                        }}
                                        className="w-full px-4 py-3 text-[15px] font-bold text-red-500 bg-red-50 hover:bg-red-100 rounded-lg text-center flex items-center justify-center gap-2 transition-colors"
                                    >
                                        <span className="material-symbols-outlined text-[20px]">logout</span>
                                        로그아웃
                                    </button>
                                </div>
                            ) : (
                                <div className="flex gap-2">
                                    <Link to="/login" onClick={() => setMobileOpen(false)} className="flex-1 block px-4 py-3 text-[15px] font-bold text-white bg-slate-800 hover:bg-slate-900 text-center rounded-lg transition-colors">로그인</Link>
                                    <Link to="/register" onClick={() => setMobileOpen(false)} className="flex-1 block px-4 py-3 text-[15px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 text-center rounded-lg transition-colors">회원가입</Link>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </nav>
        </header>
    );
}

export default Header;
