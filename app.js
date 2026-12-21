const STORAGE_KEY = "readstack_books_v2";
const GOOGLE_API_KEY = "";
let books = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
let activeTab = "unread";
let searchTimer = null;
let searchCounter = 0;
let lastBookResults = [];
let lastMangaResults = [];
let bookDisplayLimit = 8;
let openVolDrawerIdx = null;
let volDrawerLimit = 20;

const searchInput = document.getElementById("searchInput");
const clearBtn = document.getElementById("clearBtn");
const searchPanel = document.getElementById("searchPanel");
const searchHeadText = document.getElementById("searchHeadText");
const searchResultsEl = document.getElementById("searchResults");
const bookListEl = document.getElementById("bookList");
const tabUnread = document.getElementById("tabUnread");
const tabDone = document.getElementById("tabDone");
const statsPill = document.getElementById("statsPill");
const manualModal = document.getElementById("manualModal");

const ANILIST_GENRES = {
  "action": "Action", "adventure": "Adventure", "comedy": "Comedy",
  "drama": "Drama", "fantasy": "Fantasy", "horror": "Horror",
  "mystery": "Mystery", "psychological": "Psychological",
  "psychology": "Psychological", "romance": "Romance",
  "sci-fi": "Sci-Fi", "slice of life": "Slice of Life",
  "supernatural": "Supernatural", "thriller": "Thriller"
};

const JUNK_REGEX = /\b(summary|study guide|sparknotes|cliffsnotes|adaptation|adaptations|bookcaps|instaread|quickread|shortform|workbook|companion|readers \(secondary\)|analysis of|reading guide|collected works|complete novels|the collection|best collection|complete works|box set|omnibus|anthology|complete stories)\b/i;
const NON_LATIN_REGEX = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af\u0400-\u04ff\u0600-\u06ff\u0900-\u097f]/;
const FOREIGN_TITLE_REGEX = /[ßäöüÄÖÜ]|^(der|das|les|une|los|las|il|het)\s+|^die\s+[a-z]+(ung|heit|keit|schaft|en|er|e)\b/i;

const SPACELESS_MAP = {
  "onepiece": "One Piece", "deathnote": "Death Note", "demonslayer": "Demon Slayer",
  "dragonball": "Dragon Ball", "dragonballz": "Dragon Ball Z", "chainsawman": "Chainsaw Man",
  "sololeveling": "Solo Leveling", "vinlandsaga": "Vinland Saga", "bluelock": "Blue Lock",
  "bluebox": "Blue Box", "tokyoghoul": "Tokyo Ghoul", "tokyorevengers": "Tokyo Revengers",
  "blackclover": "Black Clover", "jujutsukaisen": "Jujutsu Kaisen", "attackontitan": "Attack on Titan",
  "myheroacademia": "My Hero Academia", "hunterxhunter": "Hunter x Hunter", "onepunchman": "One Punch Man",
  "spyxfamily": "Spy x Family", "fullmetalalchemist": "Fullmetal Alchemist", "fairytail": "Fairy Tail",
  "fireforce": "Fire Force", "mobpsycho": "Mob Psycho 100", "sakamotodays": "Sakamoto Days",
  "goodnightpunpun": "Goodnight Punpun", "oyasumipunpun": "Oyasumi Punpun", "hellsparadise": "Hell's Paradise",
  "grandblue": "Grand Blue", "whitenights": "White Nights", "animalfarm": "Animal Farm",
  "themetamorphosis": "The Metamorphosis", "thetrial": "The Trial", "thecastle": "The Castle",
  "theprince": "The Prince", "franzkafka": "Franz Kafka", "fyodordostoevsky": "Fyodor Dostoevsky"
};

function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[m]));
}

function cleanQuery(raw) {
  return String(raw || "").trim().replace(/\bby\b/gi, " ").replace(/\s+/g, " ").trim();
}

function normalizeText(str) {
  return String(str || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").replace(/\s+/g, " ").trim();
}

function compactText(str) {
  return normalizeText(str).replace(/\s+/g, "");
}

function fixSpacelessQuery(raw) {
  const cleaned = cleanQuery(raw);
  const comp = compactText(cleaned);
  return SPACELESS_MAP[comp] || cleaned;
}

function smartSplitCompound(word) {
  if (!word || word.includes(" ") || word.length < 6) return null;
  const m = word.match(/^([a-z]{3,})(piece|note|slayer|ball|saga|ghoul|clover|lock|punch|family|days|kaisen|titan|academia|revengers|alchemist|force|tail|leveling|paradise|blue|world|king|hero|zero|blade|knight|story|hunter|diary|geass|girl|boy|man)$/i);
  return m ? `${m[1]} ${m[2]}` : null;
}

function saveBooks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
  renderList();
}

function isAlreadyAdded(title, author) {
  const t = title.trim().toLowerCase();
  const a = author.trim().toLowerCase();
  return books.some((b) => b.title.trim().toLowerCase() === t && b.author.trim().toLowerCase() === a);
}

function renderList() {
  const unread = books.filter((b) => !b.completed);
  const done = books.filter((b) => b.completed);

  statsPill.textContent = `${unread.length} Unread • ${done.length} Done`;
  tabUnread.textContent = `Want to Read (${unread.length})`;
  tabDone.textContent = `Completed (${done.length})`;

  tabUnread.classList.toggle("active", activeTab === "unread");
  tabDone.classList.toggle("active", activeTab === "done");

  const current = activeTab === "unread" ? unread : done;
  if (current.length === 0) {
    bookListEl.innerHTML = `<div class="empty-box">${
      activeTab === "unread"
        ? "Your reading list is empty. Search for a book or manga above to add your first title."
        : "No completed titles yet. Tick an item in Want to Read to move it here."
    }</div>`;
    return;
  }

  bookListEl.innerHTML = current.map((book) => {
    const volTrackerHtml = book.isSeries ? `
      <div class="vol-tracker">
        <button class="vol-step-btn" onclick="stepVol('${book.id}', -1)">−</button>
        <button class="vol-count-btn" onclick="setVolPrompt('${book.id}')" title="Tap to jump to a volume">
          Vol ${book.currentVol || 0}${book.totalVols ? " / " + book.totalVols : ""}
        </button>
        <button class="vol-step-btn" onclick="stepVol('${book.id}', 1)">+</button>
      </div>
    ` : "";

    return `
      <div class="card">
        <div class="info">
          <div class="title">${escapeHtml(book.title)}</div>
          <div class="author">${escapeHtml(book.author)}</div>
          <div class="meta">
            <span class="tag ${book.type !== "Book" ? "manga" : ""}">${escapeHtml(book.type)}${book.category ? " • " + escapeHtml(book.category) : ""}</span>
            ${book.completed && book.completedAt ? `<span class="done-date">Completed ${escapeHtml(book.completedAt)}</span>` : ""}
          </div>
          ${volTrackerHtml}
        </div>
        <div class="card-actions">
          <button class="mark-btn" onclick="toggleComplete('${book.id}')">
            <div class="check-box ${book.completed ? "checked" : ""}">${book.completed ? "✓" : ""}</div>
            <span>${book.completed ? "Done" : "Mark Read"}</span>
          </button>
          <button class="del-btn" onclick="deleteBook('${book.id}')" title="Remove">×</button>
        </div>
      </div>
    `;
  }).join("");
}

window.stepVol = function (id, delta) {
  const book = books.find((b) => b.id === id);
  if (!book) return;
  let next = (book.currentVol || 0) + delta;
  if (next < 0) next = 0;
  if (book.totalVols && next > book.totalVols) next = book.totalVols;
  book.currentVol = next;
  saveBooks();
};

window.setVolPrompt = function (id) {
  const book = books.find((b) => b.id === id);
  if (!book) return;
  const maxText = book.totalVols ? ` (0–${book.totalVols})` : "";
  const input = prompt(`Enter current volume number for ${book.title}${maxText}:`, String(book.currentVol || 0));
  if (input === null) return;
  const num = parseInt(input, 10);
  if (isNaN(num) || num < 0) return;
  book.currentVol = book.totalVols ? Math.min(num, book.totalVols) : num;
  saveBooks();
};

window.toggleComplete = function (id) {
  const book = books.find((b) => b.id === id);
  if (!book) return;
  book.completed = !book.completed;
  book.completedAt = book.completed
    ? new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
    : null;
  saveBooks();
};

window.deleteBook = function (id) {
  if (!confirm("Remove this title from your list?")) return;
  books = books.filter((b) => b.id !== id);
  saveBooks();
};

window.addFromSearch = function (group, index) {
  const item = group === "book" ? lastBookResults[index] : lastMangaResults[index];
  if (!item || isAlreadyAdded(item.title, item.author)) return;

  books.unshift({
    id: "b_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    title: item.title, author: item.author, type: item.type, category: item.category || "",
    isSeries: group === "manga", currentVol: 0, totalVols: item.volumes || null,
    completed: false, completedAt: null
  });
  saveBooks();
  renderSearchResults();
};

window.addMangaVolume = function (mangaIdx, volNum) {
  const manga = lastMangaResults[mangaIdx];
  if (!manga) return;
  const volTitle = `${manga.title}, Vol. ${volNum}`;
  if (isAlreadyAdded(volTitle, manga.author)) return;

  books.unshift({
    id: "v_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    title: volTitle, author: manga.author, type: manga.type, category: manga.category || "",
    isSeries: false, completed: false, completedAt: null
  });
  saveBooks();
  renderSearchResults();
};

window.toggleVolDrawer = function (mangaIdx) {
  if (openVolDrawerIdx === mangaIdx) openVolDrawerIdx = null;
  else { openVolDrawerIdx = mangaIdx; volDrawerLimit = 20; }
  renderSearchResults();
};

window.loadMoreVols = function () { volDrawerLimit += 20; renderSearchResults(); };
window.showMoreBooks = function () { bookDisplayLimit += 8; renderSearchResults(); };

window.quickSearch = function (term, btnEl) {
  document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  if (btnEl) btnEl.classList.add("active");
  searchInput.value = term;
  clearBtn.style.display = "block";
  runSearch(term);
};

window.closeSearch = function () {
  searchPanel.style.display = "none";
  openVolDrawerIdx = null;
  document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
};

function searchAppleBooks(query) {
  return new Promise((resolve, reject) => {
    const cbName = "rs_apple_" + Date.now() + "_" + Math.floor(Math.random() * 10000);
    const script = document.createElement("script");
    const timer = setTimeout(() => { cleanup(); reject(new Error("AppleBooks timeout")); }, 6000);

    function cleanup() {
      clearTimeout(timer);
      delete window[cbName];
      if (script.parentNode) script.parentNode.removeChild(script);
    }

    window[cbName] = (data) => {
      cleanup();
      const list = Array.isArray(data?.results) ? data.results : [];
      resolve(list.map((item) => ({
        title: (item.trackName || "Untitled").replace(/\s*\(Unabridged\)/i, "").trim(),
        author: item.artistName || "Unknown Author",
        type: "Book",
        category: Array.isArray(item.genres)
          ? (item.genres.find((g) => g !== "Books" && g !== "Ebooks") || item.genres[0] || "")
          : "",
        popularity: (item.userRatingCount || 0) + 60,
        source: "apple"
      })));
    };

    script.onerror = () => { cleanup(); reject(new Error("AppleBooks error")); };
    script.src = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=ebook&country=US&limit=25&callback=${cbName}`;
    document.body.appendChild(script);
  });
}

async function searchGoogleBooks(query) {
  const qLower = query.toLowerCase();
  let apiQuery = query;
  if (["philosophy", "psychology", "self-help"].includes(qLower)) apiQuery = `subject:${qLower}`;
  else if (qLower === "sci-fi") apiQuery = "subject:science fiction";

  const keyPart = GOOGLE_API_KEY ? `&key=${encodeURIComponent(GOOGLE_API_KEY)}` : "";
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(apiQuery)}&langRestrict=en&printType=books&maxResults=15${keyPart}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("GoogleBooks " + res.status);
  const data = await res.json();
  if (!data.items) return [];

  return data.items.map((item) => {
    const info = item.volumeInfo || {};
    return {
      title: info.title || "Untitled",
      author: info.authors ? info.authors.slice(0, 2).join(", ") : "Unknown Author",
      type: "Book",
      category: info.categories ? info.categories[0] : "",
      popularity: (info.ratingsCount || 0) + 35,
      source: "google"
    };
  });
}

async function searchOpenLibrary(query) {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query + " language:eng")}&limit=10&fields=title,author_name,subject,edition_count`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  return (data.docs || []).map((doc) => ({
    title: doc.title || "Untitled",
    author: Array.isArray(doc.author_name) && doc.author_name.length ? doc.author_name.slice(0, 2).join(", ") : "Unknown Author",
    type: "Book",
    category: Array.isArray(doc.subject) ? (doc.subject.find((s) => s.length <= 22 && !s.includes(":")) || "") : "",
    popularity: Math.min(doc.edition_count || 1, 60),
    source: "ol"
  }));
}
async function fetchAniListRaw(variables) {
  const gql = `query($search:String,$genre:String,$country:CountryCode,$sort:[MediaSort]){
    Page(page:1,perPage:6){media(type:MANGA,search:$search,genre:$genre,countryOfOrigin:$country,sort:$sort){
      countryOfOrigin genres volumes status title{english romaji}
      staff(perPage:4){edges{role node{name{full}}}}
    }}}`;

  const res = await fetch("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: gql, variables })
  });
  if (!res.ok) throw new Error("AniList " + res.status);
  const data = await res.json();
  return data?.data?.Page?.media || [];
}

async function searchAniList(query) {
  const qLower = query.toLowerCase();
  if (["indian philosophy", "self-help", "philosophy"].includes(qLower)) return [];

  const isBrowse = qLower === "manhwa" || qLower === "manga" || Boolean(ANILIST_GENRES[qLower]);
  const variables = { sort: ["SEARCH_MATCH"] };
  if (qLower === "manhwa") { variables.country = "KR"; variables.sort = ["POPULARITY_DESC"]; }
  else if (qLower === "manga") { variables.country = "JP"; variables.sort = ["POPULARITY_DESC"]; }
  else if (ANILIST_GENRES[qLower]) { variables.genre = ANILIST_GENRES[qLower]; variables.sort = ["POPULARITY_DESC"]; }
  else { variables.search = query; }

  let list = await fetchAniListRaw(variables);

  // Fallback for other spaceless manga names not in SPACELESS_MAP
  if (!isBrowse && list.length === 0) {
    const split = smartSplitCompound(query);
    if (split) list = await fetchAniListRaw({ sort: ["SEARCH_MATCH"], search: split });
  }

  const mapped = list.map((m) => {
    const edges = m.staff?.edges || [];
    const mainStaff = edges.find((e) => /story|original/i.test(e.role)) || edges[0];
    const type = m.countryOfOrigin === "KR" ? "Manhwa" : m.countryOfOrigin === "CN" ? "Manhua" : "Manga";
    return {
      title: m.title?.english || m.title?.romaji || "Untitled",
      author: mainStaff?.node?.name?.full || "Unknown Author",
      type,
      category: m.genres?.[0] || "",
      volumes: m.volumes || null,
      status: m.status || ""
    };
  });

  if (!isBrowse) {
    const targetCompact = compactText(query);
    return mapped.filter((m) => {
      const mtCompact = compactText(m.title);
      const maCompact = compactText(m.author);
      return mtCompact.includes(targetCompact) || targetCompact.includes(mtCompact) || maCompact.includes(targetCompact);
    });
  }
  return mapped;
}

function scoreBook(item, query, isTopic, isAuthorSearch) {
  const qNorm = normalizeText(query);
  const tNorm = normalizeText(item.title);
  const aNorm = normalizeText(item.author);
  const words = qNorm.split(" ").filter((w) => w.length > 1 && w !== "the");

  let score = Math.min(60, Math.round(Math.log10((item.popularity || 1) + 1) * 22));
  if (item.source === "apple") score += 45;
  else if (item.source === "google") score += 25;
  else if (item.source === "ol") score -= 15;

  if (!isTopic) {
    const byAuthor = aNorm.includes(qNorm) && qNorm.length >= 4;
    if (isAuthorSearch) {
      if (byAuthor) {
        score += 80;
        if (tNorm === qNorm || tNorm.startsWith(qNorm + " ")) score -= 95;
      } else if (tNorm === qNorm) {
        score -= 75; // Push biographies below the author's own books
      }
    } else {
      if (tNorm === qNorm || tNorm === "the " + qNorm || "the " + tNorm === qNorm) score += 140;
      else if (tNorm.startsWith(qNorm) || tNorm.replace(/^the\s+/, "").startsWith(qNorm)) score += 85;
      else if (tNorm.includes(qNorm)) score += 45;
    }

    words.forEach((w) => {
      if (tNorm.includes(w)) score += 12;
      if (aNorm.includes(w)) score += 16;
    });
  }

  // Prefer crisp original titles over bloated "Original 1925 Unabridged Classics" subtitles
  if (item.title.length > 48 || /(unabridged|annotated|illustrated|complete edition|original \d{4}|classics\))/i.test(item.title)) {
    score -= 35;
  }
  if (JUNK_REGEX.test(item.title + " " + item.category + " " + item.author)) score -= 190;
  if (item.author === "Unknown Author") score -= 25;
  return score;
}

function rankAndDedupeBooks(items, query, mangaList) {
  const qLower = query.trim().toLowerCase();
  const qNorm = normalizeText(query);
  const isTopic = ["philosophy", "psychology", "indian philosophy", "self-help", "sci-fi"].includes(qLower);

  const mangaKeys = mangaList.map((m) => compactText(m.title));
  const filtered = items.filter((item) => {
    if (NON_LATIN_REGEX.test(item.title) || NON_LATIN_REGEX.test(item.author)) return false;
    if (FOREIGN_TITLE_REGEX.test(item.title)) return false;
    if (item.source === "ol" && /\b(fantastique|littérature|allemand|français)\b/i.test(item.category)) return false;

    const tComp = compactText(item.title);
    const isMangaVol = /\b(vol\.?|volume|#)\s*\d+/i.test(item.title) || /\s+\d{1,3}$/.test(item.title.trim());
    if (isMangaVol && mangaKeys.some((mk) => mk.length >= 4 && tComp.includes(mk))) return false;
    return true;
  });

  const authorHits = filtered.filter((it) => normalizeText(it.author).includes(qNorm) && qNorm.length >= 4).length;
  const isAuthorSearch = !isTopic && authorHits >= 2;

  const sorted = [...filtered].sort((a, b) => scoreBook(b, query, isTopic, isAuthorSearch) - scoreBook(a, query, isTopic, isAuthorSearch));

  const seen = new Set();
  return sorted.filter((item) => {
    const baseTitle = item.title.split(":")[0].replace(/\([^)]*\)/g, "").trim();
    const tKey = normalizeText(baseTitle).replace(/^the\s+/, "").replace(/\s+/g, "");
    const aKey = normalizeText(item.author.split(",")[0]).split(" ").pop() || "";
    const key = tKey + "|" + aKey;
    if (!tKey || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function renderBookGroup(items) {
  const visible = items.slice(0, bookDisplayLimit);
  let html = visible.map((item, idx) => {
    const added = isAlreadyAdded(item.title, item.author);
    return `
      <div class="result-row">
        <div class="info">
          <div class="title">${escapeHtml(item.title)}</div>
          <div class="author">${escapeHtml(item.author)}</div>
          <span class="tag">${escapeHtml(item.type)}${item.category ? " • " + escapeHtml(item.category) : ""}</span>
        </div>
        <button class="add-btn ${added ? "added" : ""}" onclick="addFromSearch('book', ${idx})" ${added ? "disabled" : ""}>
          ${added ? "Added ✓" : "+ Add"}
        </button>
      </div>
    `;
  }).join("");

  if (items.length > bookDisplayLimit) {
    html += `<button class="show-more-btn" onclick="showMoreBooks()">Show More Books (${items.length - bookDisplayLimit} more)</button>`;
  }
  return html;
}

function renderMangaGroup(items) {
  return items.map((item, idx) => {
    const added = isAlreadyAdded(item.title, item.author);
    const volText = item.volumes ? `${item.volumes} Vols` : "Ongoing";
    const isDrawerOpen = openVolDrawerIdx === idx;

    let drawerHtml = "";
    if (isDrawerOpen) {
      const maxVols = item.volumes ? Math.min(volDrawerLimit, item.volumes) : volDrawerLimit;
      let rows = "";
      for (let v = 1; v <= maxVols; v++) {
        const vTitle = `${item.title}, Vol. ${v}`;
        const vAdded = isAlreadyAdded(vTitle, item.author);
        rows += `
          <div class="vol-item">
            <span>${escapeHtml(item.title)}, <strong>Vol. ${v}</strong></span>
            <button class="add-btn small ${vAdded ? "added" : ""}" onclick="addMangaVolume(${idx}, ${v})" ${vAdded ? "disabled" : ""}>
              ${vAdded ? "Added ✓" : "+ Add"}
            </button>
          </div>
        `;
      }
      const canLoadMore = !item.volumes || maxVols < item.volumes;
      drawerHtml = `
        <div class="vol-drawer">
          ${rows}
          ${canLoadMore ? `<button class="show-more-btn" onclick="loadMoreVols()">Load Next 20 Volumes</button>` : ""}
        </div>
      `;
    }

    return `
      <div class="result-row">
        <div class="info">
          <div class="title">${escapeHtml(item.title)}</div>
          <div class="author">${escapeHtml(item.author)}</div>
          <span class="tag manga">${escapeHtml(item.type)}${item.category ? " • " + escapeHtml(item.category) : ""} • ${volText}</span>
        </div>
        <div class="result-actions">
          <button class="add-btn ${added ? "added" : ""}" onclick="addFromSearch('manga', ${idx})" ${added ? "disabled" : ""}>
            ${added ? "Added ✓" : "+ Add Series"}
          </button>
          <button class="vol-toggle-btn" onclick="toggleVolDrawer(${idx})">
            Volumes ${isDrawerOpen ? "▴" : "▾"}
          </button>
        </div>
      </div>
      ${drawerHtml}
    `;
  }).join("");
}

function renderSearchResults(errorMsg = "") {
  if (errorMsg) {
    searchResultsEl.innerHTML = `<div class="search-status">${escapeHtml(errorMsg)}</div>`;
    return;
  }
  if (lastBookResults.length === 0 && lastMangaResults.length === 0) {
    searchResultsEl.innerHTML = `<div class="search-status">No matches found. Try another keyword or add it manually below.</div>`;
    return;
  }

  const qCompact = compactText(searchInput.value);
  const exactMangaMatch = lastMangaResults.some((m) => compactText(m.title) === qCompact || compactText(m.title).includes(qCompact));
  const mangaFirst = qCompact === "manga" || qCompact === "manhwa" || exactMangaMatch;

  let html = "";
  if (mangaFirst) {
    if (lastMangaResults.length) html += `<div class="section-label">Manga & Manhwa</div>` + renderMangaGroup(lastMangaResults);
    if (lastBookResults.length) html += `<div class="section-label">Books & Novels</div>` + renderBookGroup(lastBookResults);
  } else {
    if (lastBookResults.length) html += `<div class="section-label">Books & Novels</div>` + renderBookGroup(lastBookResults);
    if (lastMangaResults.length) html += `<div class="section-label">Manga & Manhwa</div>` + renderMangaGroup(lastMangaResults);
  }
  searchResultsEl.innerHTML = html;
}

async function runSearch(query) {
  const trimmed = query.trim();
  if (trimmed.length < 2) { searchPanel.style.display = "none"; return; }

  const effectiveQuery = fixSpacelessQuery(trimmed);
  const currentCall = ++searchCounter;
  bookDisplayLimit = 8;
  openVolDrawerIdx = null;
  searchPanel.style.display = "block";
  searchHeadText.textContent = `Results for "${trimmed}"`;
  searchResultsEl.innerHTML = `<div class="search-status">Searching books & manga...</div>`;

  const [appleRes, gbRes, olRes, aniRes] = await Promise.allSettled([
    searchAppleBooks(effectiveQuery),
    searchGoogleBooks(effectiveQuery),
    searchOpenLibrary(effectiveQuery),
    searchAniList(effectiveQuery)
  ]);

  if (currentCall !== searchCounter) return;

  const combinedBooks = [
    ...(appleRes.status === "fulfilled" ? appleRes.value : []),
    ...(gbRes.status === "fulfilled" ? gbRes.value : []),
    ...(olRes.status === "fulfilled" ? olRes.value : [])
  ];

  const mList = aniRes.status === "fulfilled" ? aniRes.value : [];

  if (combinedBooks.length === 0 && mList.length === 0) {
    lastBookResults = []; lastMangaResults = [];
    renderSearchResults("No matches found or unable to reach servers.");
    return;
  }

  lastMangaResults = mList.slice(0, 4);
  lastBookResults = rankAndDedupeBooks(combinedBooks, effectiveQuery, lastMangaResults).slice(0, 24);
  renderSearchResults();
}

searchInput.addEventListener("input", () => {
  const val = searchInput.value;
  clearBtn.style.display = val ? "block" : "none";
  document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  clearTimeout(searchTimer);
  if (val.trim().length < 2) { searchPanel.style.display = "none"; return; }
  searchTimer = setTimeout(() => runSearch(val), 350);
});

searchInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); clearTimeout(searchTimer); runSearch(searchInput.value); }
});

clearBtn.addEventListener("click", () => {
  searchInput.value = ""; clearBtn.style.display = "none"; closeSearch(); searchInput.focus();
});

tabUnread.addEventListener("click", () => { activeTab = "unread"; renderList(); });
tabDone.addEventListener("click", () => { activeTab = "done"; renderList(); });

document.getElementById("openManualBtn").addEventListener("click", () => {
  manualModal.classList.add("open"); document.getElementById("manualTitle").focus();
});
document.getElementById("cancelManual").addEventListener("click", () => {
  manualModal.classList.remove("open");
});
document.getElementById("saveManual").addEventListener("click", () => {
  const title = document.getElementById("manualTitle").value.trim();
  const author = document.getElementById("manualAuthor").value.trim() || "Unknown Author";
  const type = document.getElementById("manualType").value;
  if (!title) return alert("Please enter a book or manga title.");
  if (isAlreadyAdded(title, author)) return alert("This title is already in your list.");

  books.unshift({
    id: "m_" + Date.now(), title, author, type,
    category: "Manual", isSeries: type !== "Book", currentVol: 0, totalVols: null,
    completed: false, completedAt: null
  });
  document.getElementById("manualTitle").value = "";
  document.getElementById("manualAuthor").value = "";
  manualModal.classList.remove("open");
  activeTab = "unread";
  saveBooks();
});

renderList();
