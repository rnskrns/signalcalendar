const dedicated = {'다룽':['96','룽이봤'], '최또':['98','또이봤'], '카나시':['103','카이봤']};
const boardHeadings = {
    '24': ['시그널', '시이봤'],
    '70': ['요리', '외식'],
    '96': ['반응', '정보', '민물', '시그널', '타스', '리캡'],
    '98': ['반응', '정보', '똥글', '시그널', '타스', '리캡', '챗GPT', '와우'],
    '103': ['반응', '정보', '닭발', '시그널', '타스', '리캡', '영화', '뉴나시 레퍼런스']
};

function request(member, board, page, onConnectionDelay) {
    return new Promise((resolve, reject) => {
        const requestId = crypto.randomUUID();
        function stopWaiting() {
            clearTimeout(connectionTimer);
            clearTimeout(responseTimer);
            window.removeEventListener('message', receive);
        }
        let acknowledged = false;
        const connectionTimer = setTimeout(onConnectionDelay, 5000);
        const responseTimer = setTimeout(() => {
            stopWaiting();
            const error = new Error('카페 조회 응답이 지연되고 있어요. 다시 시도해 주세요.');
            if (!acknowledged) error.code = 'SIGNAL_EXTENSION_UNAVAILABLE';
            reject(error);
        }, 120000);
        function receive(event) {
            if (event.source !== window || event.origin !== location.origin ||
                event.data?.requestId !== requestId) return;
            if (event.data.type === 'SIGNAL_CAFE_FEED_ACK') {
                acknowledged = true;
                clearTimeout(connectionTimer);
                return;
            }
            if (event.data.type !== 'SIGNAL_CAFE_FEED_RESPONSE') return;
            stopWaiting();
            resolve(event.data.result);
        }
        window.addEventListener('message', receive);
        window.postMessage({type:'SIGNAL_CAFE_FEED_REQUEST', requestId, member, board, page}, location.origin);
    });
}

const PERIODS = [
    ['week', '1주'], ['month', '1개월'], ['quarter', '3개월'],
    ['half', '6개월'], ['year', '1년'], ['custom', '직접입력']
];
const MAX_PAGES_PER_LOAD = 40;

function startOfDay(date) {
    const next = new Date(date);
    next.setHours(0, 0, 0, 0);
    return next;
}
function endOfDay(date) {
    const next = new Date(date);
    next.setHours(23, 59, 59, 999);
    return next;
}
function periodStart(period, now = new Date()) {
    const date = startOfDay(now);
    if (period === 'week') date.setDate(date.getDate() - 7);
    else if (period === 'month') date.setMonth(date.getMonth() - 1);
    else if (period === 'quarter') date.setMonth(date.getMonth() - 3);
    else if (period === 'half') date.setMonth(date.getMonth() - 6);
    else if (period === 'year') date.setFullYear(date.getFullYear() - 1);
    return date;
}
function toDateInputValue(date) {
    const pad = value => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function fromDateInputValue(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    return match ? new Date(+match[1], +match[2] - 1, +match[3]) : null;
}
// 글 작성 시각을 ms 로 변환한다. 해석할 수 없으면 null.
function parsePostTime(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
    if (typeof value !== 'string') return null;
    const text = value.trim();
    if (!text) return null;
    let match = /^(\d{1,2}):(\d{2})$/.exec(text);
    if (match) {
        const date = new Date();
        date.setHours(+match[1], +match[2], 0, 0);
        return date.getTime();
    }
    match = /^(\d{2}|\d{4})[.\-/]\s*(\d{1,2})[.\-/]\s*(\d{1,2})\.?(?:\s+(\d{1,2}):(\d{2}))?/.exec(text);
    if (match) {
        const year = match[1].length === 2 ? 2000 + +match[1] : +match[1];
        return new Date(year, +match[2] - 1, +match[3], +(match[4] || 0), +(match[5] || 0)).getTime();
    }
    const parsed = Date.parse(text);
    return Number.isNaN(parsed) ? null : parsed;
}

let refreshOpenedPosts;
window.addEventListener('focus', () => refreshOpenedPosts?.());
document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshOpenedPosts?.();
});

export function renderCafeFeed(container, member, navigation, canConfirm) {
    if (container.querySelector('.signal-cafe-feed')?.dataset.member === member) return;
    container.className = 'signal-centered-content signal-cafe-page w-full mx-auto pb-6';
    container.innerHTML = navigation + '<div class="signal-cafe-layout"><aside class="signal-cafe-index" aria-label="게시판"><header><strong>게시판</strong><i class="fi fi-rr-list" aria-hidden="true"></i></header><div class="calendar-index-options" role="group" aria-label="게시판"></div></aside><section class="signal-cafe-feed p-5"><header class="signal-cafe-header"><div class="flex flex-wrap items-center gap-3"><h2 class="text-2xl font-bold">놓친 글 모아보기</h2><a class="signal-cafe-action" href="https://naver.me/xuFjYjiE" target="_blank" rel="noopener noreferrer">설명</a></div><input class="signal-cafe-search" type="search" aria-label="제목 또는 닉네임 검색" placeholder="제목 또는 닉네임 검색"></header><div class="signal-cafe-tabs" role="tablist" aria-label="말머리"></div><div class="signal-cafe-controls flex gap-3 my-4"><output class="signal-cafe-count" aria-live="polite"></output></div><p role="status"></p><div class="grid gap-3"></div><button type="button" class="mt-4 border rounded-lg p-2" hidden>더 보기</button></section></div>';
    const section = container.querySelector('.signal-cafe-feed');
    section.dataset.member = member;
    const tabs = section.querySelector('.signal-cafe-tabs');
    let headingValue = '', tabsKey = '';
    const search = section.querySelector('input[type="search"]');
    const count = section.querySelector('output');
    const countValue = document.createElement('strong');
    count.title = '현재 표시 중인 미반응 글 개수';
    count.append('미반응 글 ', countValue);
    const boardGroup = container.querySelector('.signal-cafe-index .calendar-index-options');
    const boardNames = new Map([dedicated[member], ['24','시그널 핫클립'], ['70','꺼억'], ['44','AI그림']]);
    let boardId = dedicated[member][0];
    const status = section.querySelector('[role=status]');
    const cards = status.nextElementSibling;
    const more = cards.nextElementSibling;
    more.className = 'signal-cafe-action signal-cafe-more';
    const controls = section.querySelector('.signal-cafe-controls');
    controls.style.flexWrap = 'wrap';
    const all = document.createElement('button');
    const reset = document.createElement('button');
    for (const [button, label] of [[all, '전체 확인'], [reset, '초기화']]) {
        button.type = 'button';
        button.className = 'signal-cafe-action signal-cafe-admin';
        button.textContent = label;
        controls.append(button);
    }
    // 정렬 / 기간 컨트롤 (오른쪽)
    const range = document.createElement('div');
    range.className = 'signal-cafe-range';
    const sortSelect = document.createElement('select');
    sortSelect.setAttribute('aria-label', '정렬');
    sortSelect.append(new Option('오래된 순', 'asc'), new Option('최신 순', 'desc'));
    sortSelect.value = 'asc';
    const periodGroup = document.createElement('div');
    periodGroup.className = 'signal-cafe-periods';
    periodGroup.setAttribute('role', 'group');
    periodGroup.setAttribute('aria-label', '불러올 기간');
    const customRow = document.createElement('div');
    customRow.className = 'signal-cafe-custom';
    customRow.hidden = true;
    const customStart = document.createElement('input');
    const customEnd = document.createElement('input');
    for (const [input, label] of [[customStart, '시작일'], [customEnd, '종료일']]) {
        input.type = 'date';
        input.setAttribute('aria-label', label);
        input.max = toDateInputValue(new Date());
    }
    customRow.append(customStart, '~', customEnd);
    // 기간 버튼: 현재 기간만 보이는 토글 + 옆으로 열리고 접히는 옵션 묶음
    const periodToggle = document.createElement('button');
    periodToggle.type = 'button';
    periodToggle.className = 'signal-cafe-action signal-cafe-period-toggle';
    periodToggle.setAttribute('aria-expanded', 'false');
    periodToggle.title = '불러올 기간 선택';
    const periodLabel = document.createElement('span');
    periodToggle.append('기간 ', periodLabel);
    periodToggle.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>');
    const periodOptions = document.createElement('div');
    periodOptions.className = 'signal-cafe-period-options';
    periodOptions.inert = true;
    periodGroup.append(periodToggle, periodOptions);
    function setPeriodOpen(open) {
        periodOptions.classList.toggle('is-open', open);
        periodOptions.inert = !open;
        periodToggle.setAttribute('aria-expanded', String(open));
    }
    periodToggle.onclick = () => setPeriodOpen(periodToggle.getAttribute('aria-expanded') !== 'true');
    periodGroup.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            setPeriodOpen(false);
            periodToggle.focus();
        }
    });
    range.append(periodGroup, sortSelect, customRow);
    controls.append(range);
    let period = 'month';
    let sortOrder = 'asc';
    customStart.value = toDateInputValue(periodStart('month'));
    customEnd.value = toDateInputValue(new Date());
    function getRange() {
        if (period === 'custom') {
            let start = fromDateInputValue(customStart.value);
            let end = fromDateInputValue(customEnd.value);
            if (start && end && start > end) [start, end] = [end, start];
            return {
                start: startOfDay(start || periodStart('month')).getTime(),
                end: endOfDay(end || new Date()).getTime()
            };
        }
        return { start: periodStart(period).getTime(), end: Infinity };
    }
    for (const [key, label] of PERIODS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'signal-cafe-action';
        button.dataset.period = key;
        button.textContent = label;
        button.setAttribute('aria-pressed', String(key === period));
        button.onclick = () => {
            setPeriodOpen(false);
            if (key === period) return;
            period = key;
            for (const option of periodOptions.children) {
                option.setAttribute('aria-pressed', String(option.dataset.period === key));
            }
            periodLabel.textContent = label;
            customRow.hidden = key !== 'custom';
            onRangeChange();
        };
        periodOptions.append(button);
    }
    periodLabel.textContent = PERIODS.find(([key]) => key === period)[1];
    for (const input of [customStart, customEnd]) input.addEventListener('change', () => onRangeChange());
    sortSelect.addEventListener('change', () => {
        sortOrder = sortSelect.value;
        paint();
    });
    // 게시판 선택: 월간 일정의 일정 필터처럼 왼쪽 패널에서 하나씩 고른다.
    const boardColors = { '24': '#f59e0b', '70': '#43a047', '44': '#8e6bd8' };
    for (const [id, name] of boardNames) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'calendar-index-option' + (id === boardId ? ' is-active' : '');
        button.style.setProperty('--index-color', boardColors[id] || 'var(--page-accent, #1e88e5)');
        button.dataset.board = id;
        button.setAttribute('aria-pressed', String(id === boardId));
        const dot = document.createElement('i');
        const label = document.createElement('span');
        label.textContent = name;
        const check = document.createElement('b');
        check.className = 'fi fi-rr-check';
        button.append(dot, label, check);
        button.onclick = () => {
            if (id === boardId) return;
            boardId = id;
            for (const option of boardGroup.children) {
                const active = option.dataset.board === id;
                option.setAttribute('aria-pressed', String(active));
                option.classList.toggle('is-active', active);
            }
            load(true);
        };
        boardGroup.append(button);
    }
    cards.className = 'signal-cafe-grid';
    let posts = [], generation = 0, loading = false, confirmed = new Set();
    let nextPage = 1, hasMore = true;
    let seq = 0, frontier = null;
    const postTime = post => post.timeMs;
    // 마지막으로 읽은 페이지의 가장 새 글이 기간 시작일보다 오래됐으면 더 읽을 필요가 없다.
    const isCovered = () => frontier !== null && frontier < getRange().start;
    const openedPosts = new Map();
    let checkingOpenedPosts = false;
    refreshOpenedPosts = async () => {
        if (!section.isConnected || document.hidden || loading || checkingOpenedPosts || !openedPosts.size) return;
        const board = boardId;
        const token = generation;
        const entries = [...openedPosts];
        openedPosts.clear();
        const removed = new Set();
        const pages = new Map();
        function readPage(page) {
            if (!pages.has(page)) pages.set(page, request(member, board, page));
            return pages.get(page);
        }
        checkingOpenedPosts = true;
        try {
            for (const [id, page] of entries) {
                const current = await readPage(page);
                if (!Array.isArray(current?.posts) || current.posts.some(post => post.id === id)) continue;
                // New or deleted articles can move a post to an adjacent page.
                const neighbors = await Promise.all([
                    ...(page > 1 ? [readPage(page - 1)] : []),
                    ...(current.hasMore ? [readPage(page + 1)] : [])
                ]);
                if (neighbors.every(result => Array.isArray(result?.posts) && !result.posts.some(post => post.id === id))) {
                    removed.add(id);
                }
            }
            if (section.isConnected && generation === token && removed.size) {
                posts = posts.filter(post => !removed.has(post.id));
                applyFilters();
            }
        } catch {
            // Keep the displayed results if rechecking fails.
        } finally {
            checkingOpenedPosts = false;
        }
    };
    const storageKey = () => `signal-cafe-confirmed:${member}:${boardId}`;
    function readConfirmed() {
        try {
            const value = JSON.parse(localStorage.getItem(storageKey()) || '[]');
            return new Set(Array.isArray(value) ? value : []);
        } catch {
            return new Set();
        }
    }
    function saveConfirmed(next) {
        if (!canConfirm()) return;
        try {
            localStorage.setItem(storageKey(), JSON.stringify([...next]));
        } catch {
            status.textContent = '이 브라우저에 확인 기록을 저장할 수 없어요.';
            return;
        }
        confirmed = next;
        paint();
        if (!loading) status.textContent = cards.childElementCount ? '' : '표시할 미반응 글이 없어요.';
    }
    const searchText = value => String(value ?? '').normalize('NFC').toLocaleLowerCase('ko');
    const visiblePosts = () => {
        const query = searchText(search.value.trim());
        const { start, end } = getRange();
        const direction = sortOrder === 'asc' ? 1 : -1;
        return posts.filter(post => {
            const time = postTime(post);
            return /^\d+$/.test(post.id) && !confirmed.has(post.id) && (!headingValue || post.heading === headingValue) &&
                (time === null || (time >= start && time <= end)) &&
                (!query || searchText(post.title).includes(query) || searchText(post.writer).includes(query));
        }).sort((a, b) => {
            const timeA = postTime(a), timeB = postTime(b);
            if (timeA !== null && timeB !== null && timeA !== timeB) return (timeA - timeB) * direction;
            // 서버는 최신 글부터 내려주므로 seq 가 클수록 오래된 글이다.
            return (b.seq - a.seq) * direction;
        });
    };
    function syncTabs() {
        for (const tab of tabs.children) {
            const active = tab.dataset.heading === headingValue;
            tab.setAttribute('aria-selected', String(active));
            tab.tabIndex = active ? 0 : -1;
        }
    }
    function updateHeadings(selected = headingValue) {
        const values = [...new Set(boardId === '44' ? ['시그널', member] :
            [...(boardHeadings[boardId] || []), ...posts.map(post => post.heading).filter(Boolean)])];
        headingValue = values.includes(selected) ? selected : '';
        const key = values.join('\u0000');
        if (key !== tabsKey) {
            tabsKey = key;
            tabs.replaceChildren(...['', ...values].map(value => {
                const tab = document.createElement('button');
                tab.type = 'button';
                tab.className = 'signal-cafe-tab';
                tab.setAttribute('role', 'tab');
                tab.dataset.heading = value;
                tab.textContent = value || '전체';
                return tab;
            }));
        }
        syncTabs();
    }
    function paint() {
        cards.replaceChildren();
        const visible = visiblePosts();
        countValue.textContent = `${visible.length}개`;
        all.disabled = !visible.length;
        reset.disabled = !confirmed.size;
        for (const post of visible) {
            const item = document.createElement('article');
            item.className = 'signal-cafe-item';
            const card = document.createElement('a');
            card.className = 'signal-cafe-card';
            card.href = 'https://cafe.naver.com/restormy/' + post.id;
            card.target = '_blank';
            card.rel = 'noopener noreferrer';
            function rememberPost() {
                openedPosts.set(post.id, post.sourcePage);
            }
            card.addEventListener('click', rememberPost);
            card.addEventListener('auxclick', event => {
                if (event.button === 1) rememberPost();
            });
            const thumb = document.createElement('div');
            thumb.className = 'signal-cafe-thumb';
            if (/^https:\/\/[^/]*\.pstatic\.net\//i.test(post.thumbnail)) {
                const img = document.createElement('img');
                img.alt = '';
                img.loading = 'lazy';
                img.src = post.thumbnail;
                img.referrerPolicy = 'no-referrer';
                img.onerror = () => thumb.remove();
                thumb.replaceChildren(img);
            }
            const body = document.createElement('div');
            body.className = 'signal-cafe-card-body';
            const time = typeof post.time === 'number' ? new Date(post.time).toLocaleString('ko-KR', {timeZone:'Asia/Seoul'}) : post.time;
            for (const [tag, value] of [
                ['div', [boardNames.get(boardId), post.heading].filter(Boolean).join(' · ')],
                ['strong', post.title],
                ['div', [post.writer, time, '조회 ' + (post.views ?? '—'), '좋아요 ' + post.likes, '댓글 ' + post.comments].filter(Boolean).join(' · ')]
            ]) {
                const line = document.createElement(tag);
                line.textContent = value;
                body.append(line);
            }
            card.append(body);
            if (thumb.childElementCount) card.append(thumb);
            const mark = document.createElement('button');
            mark.type = 'button';
            mark.className = 'signal-cafe-action signal-cafe-confirm signal-cafe-admin';
            mark.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
            mark.title = '확인 (목록에서 숨기기)';
            mark.setAttribute('aria-label', post.title + ' 확인');
            mark.onclick = () => saveConfirmed(new Set([...confirmed, post.id]));
            item.append(card, mark);
            cards.append(item);
        }
    }
    async function load(fresh = false) {
        const token = ++generation;
        const selectedBoard = boardId;
        if (fresh) {
            openedPosts.clear();
            posts = [];
            nextPage = 1;
            hasMore = true;
            seq = 0;
            frontier = null;
            confirmed = readConfirmed();
            updateHeadings('');
        }
        loading = true;
        more.hidden = true;
        paint();
        const loadingMessage = '미반응 글을 불러오는 중…';
        status.textContent = loadingMessage;
        function showInstallLink() {
            if (token !== generation || !section.isConnected) return;
            const notice = document.createElement('span');
            notice.className = 'signal-cafe-install';
            const copy = document.createElement('span');
            copy.className = 'signal-cafe-install-copy';
            const title = document.createElement('strong');
            title.textContent = 'Signal 확장 프로그램 연결이 확인되지 않았어요.';
            const instructions = document.createElement('span');
            instructions.textContent = '설치한 뒤 페이지를 새로고침해 주세요.';
            copy.append(title, instructions);
            const install = document.createElement('a');
            install.href = 'https://chromewebstore.google.com/detail/dblpllkikodcdlmfohdnljegobdbhinl?utm_source=item-share-cb';
            install.target = '_blank';
            install.rel = 'noopener noreferrer';
            install.className = 'signal-cafe-action signal-cafe-install-link';
            install.textContent = 'Signal 확장 프로그램 설치';
            notice.append(copy, install);
            status.replaceChildren(notice);
        }
        try {
            // 최신 글부터 내려오므로, 선택한 기간의 시작일을 지날 때까지 페이지를 읽는다.
            let pagesRead = 0;
            while (hasMore && !isCovered() && pagesRead < MAX_PAGES_PER_LOAD) {
                const result = await request(member, selectedBoard, nextPage, showInstallLink);
                if (token !== generation || !section.isConnected) return;
                if (!Array.isArray(result?.posts)) throw new Error(result?.error || '카페 응답을 읽을 수 없어요.');
                status.textContent = loadingMessage;
                let newest = null;
                for (const post of result.posts) {
                    const timeMs = parsePostTime(post.time);
                    if (timeMs !== null && (newest === null || timeMs > newest)) newest = timeMs;
                    if (selectedBoard === '44' && !['시그널', member].includes(post.heading)) continue;
                    if (!posts.some(item => item.id === post.id)) {
                        posts.push({ ...post, sourcePage: nextPage, seq: seq++, timeMs });
                    }
                }
                frontier = newest;
                updateHeadings();
                paint();
                nextPage++;
                hasMore = Boolean(result.hasMore);
                pagesRead++;
            }
            loading = false;
            more.hidden = !(hasMore && !isCovered());
            status.textContent = cards.childElementCount ? '' : '선택한 기간에 표시할 미반응 글이 없어요.';
            if (document.hasFocus()) refreshOpenedPosts?.();
        } catch (error) {
            if (token === generation && section.isConnected) {
                loading = false;
                more.hidden = false;
                status.textContent = error.message;
                if (error.code === 'SIGNAL_EXTENSION_UNAVAILABLE') showInstallLink();
            }
        }
    }
    // 기간이 바뀌면 이미 읽은 글은 걸러서 보여주고, 더 과거가 필요하면 이어서 불러온다.
    function onRangeChange() {
        paint();
        if (loading) return;
        if (hasMore && !isCovered()) {
            load();
        } else {
            more.hidden = true;
            if (!status.querySelector('.signal-cafe-install')) {
                status.textContent = cards.childElementCount ? '' : '선택한 기간에 표시할 미반응 글이 없어요.';
            }
        }
    }
    function applyFilters() {
        paint();
        if (!loading && !status.querySelector('.signal-cafe-install')) {
            status.textContent = cards.childElementCount ? '' : '현재 조건에 맞는 미반응 글이 없어요.';
        }
    }
    tabs.addEventListener('click', event => {
        const tab = event.target.closest('[role="tab"]');
        if (!tab || tab.dataset.heading === headingValue) return;
        headingValue = tab.dataset.heading;
        syncTabs();
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        applyFilters();
    });
    tabs.addEventListener('keydown', event => {
        const list = [...tabs.children];
        const index = list.indexOf(document.activeElement);
        if (index < 0) return;
        let next;
        if (event.key === 'ArrowRight') next = (index + 1) % list.length;
        else if (event.key === 'ArrowLeft') next = (index - 1 + list.length) % list.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = list.length - 1;
        else return;
        event.preventDefault();
        list[next].focus();
        list[next].click();
    });
    search.addEventListener('input', applyFilters);
    all.onclick = () => saveConfirmed(new Set([...confirmed, ...visiblePosts().map(post => post.id)]));
    reset.onclick = () => saveConfirmed(new Set());
    more.onclick = () => { if (!loading) load(); };
    load(true);
    if (document.scrollingElement) document.scrollingElement.scrollLeft = 0;
}
