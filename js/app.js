import {
  checkApp,
  DEFAULT_TOKEN,
  lookupApp,
  lookupByPackage,
  lookupPackages,
  storeNames,
  ocmsHeaders,
  parseRepo,
  githubReleases,
  appDetails,
  storeListing,
  channelObbs,
  claimOffer,
  appPage,
  mergeMedia,
  spatialIcons,
  myEntitlements,
  appIcon,
  accountProfile,
  peopleCounts,
  peopleList,
  peopleRequests,
  peopleRecentlyMet,
  peopleNearby,
  peopleChats,
  peopleSuggested,
  personDetails,
  globalSearch,
  appTraits,
  appDestinations,
  avatarStickers,
  headsetPhotos,
  storeAccount,
  storeCreditHistory,
  relatedApps,
  extraOn,
  FOR_YOU_SECTION,
  appBundles,
  storeReferrals,
  worldStoreExtras,
  accountAvatars,
  mediaDetails,
  submissionDetail,
  horizonPlusSections,
  horizonPlusSection,
  myReleaseChannels,
  headsetPlaytime,
  cloudBackups,
  backupRules,
  fetchCloudBackup,
  savedWorlds,
  ownedIaps,
  binaryDetails,
  worldDetails,
  lookupWorld,
  parseWorldId,
  worldShelf,
  WORLD_SHELVES,
  searchPeople,
  publishedWorlds,
  worldFlags,
  appReviewSummary,
  appReviews,
  REVIEW_SORTS,
  appAddons,
  appAchievements,
  appLeaderboards,
  leaderboardEntries,
  LEADERBOARD_VIEWS,
  releaseNotes,
  purchaseHistory,
  morePurchases,
  PURCHASES_PAGE,
  horizonPlus,
  storeFront,
  storeSection,
  topCharts,
  wishlist,
  appDevPosts,
  recentPresence,
  avatarInfo,
  devicePTCStatus,
  accountDevices,
  orgApps,
  setDevicePTC,
  downloadURL,
  canDownload,
  riftMetadata,
  riftManifestBytes,
  riftSegmentUrl,
  riftSegmentDirectUrl,
  useExtensionRelay,
  extensionRelayOn,
  ocmsVersions,
  searchStore,
  defaultApps,
  DEFAULT_APP_TRIGGERS,
  HMD_TYPES,
  parseAppId,
  loadSettings,
  saveSettings,
  clearSettings,
  needsRelay,
  updaterToken,
  otaRequest,
  OTA_DEVICE_TYPES,
  OTA_PUBLIC_TOKEN,
  OTA_SELECTION,
  otaParams,
} from "./check.js?v=272";

const DEVICE = { ANDROID_6DOF: "Quest", ANDROID_3DOF: "Go", ANDROID: "Go", PC: "Rift" };

/* A platform the map does not name (HORIZON_UNITY_WORLD and the like) is shown in
   words rather than as the raw enum, which cannot wrap and pushed the library
   table past the edge of the screen. */
function deviceName(platform) {
  if (!platform) return null;
  return DEVICE[platform] ?? String(platform).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/* Inside the headset app (android/), which hands the page a small bridge. There
   the Device screens have nothing to talk to — ADB wants a PC and CompanionServer
   wants Web Bluetooth, which the app's web view does not have — so they are put
   away, along with the relay settings (the app runs its own) and the steps for
   copying a token by hand, and Settings offers sign-in through Meta's own login
   instead. Anything marked data-not-in-app is hidden by the in-app class. */
const IN_APP = typeof window.MetaDBApp === "object" && window.MetaDBApp !== null;
/* What the installed headset app can do (1.3 and later say; older ones have none of
   the newer features), so the site uses a feature only where the app has it. */
const APP_CAPS = (() => {
  if (!IN_APP) return { features: [] };
  try {
    return JSON.parse(window.MetaDBApp.capabilities?.() ?? '{"features":[]}');
  } catch {
    return { features: [] };
  }
})();
const appHas = (feature) => Array.isArray(APP_CAPS.features) && APP_CAPS.features.includes(feature);
if (IN_APP) document.documentElement.classList.add("in-app");


/* System apps are identified by package name and have no store ID, so they get
   keyed by package instead. Nothing else in the UI needs to care which it is. */
const keyOf = (app) => app.id ?? app.packageName;

/* Every optional column. The App name is not listed — a row with no name would
   be useless, so it is the one thing that cannot be switched off. */
const COLUMNS = [
  ["c-dev", "Device"],
  ["c-chan", "Channel"],
  ["c-price", "Price"],
  ["c-ver", "Version"],
  ["c-build", "Build"],
  ["c-date", "Date"],
  /* Only Your entitlements has these three — the library is the only thing
     that reports them — but they switch off the same way as the rest. */
  ["c-used", "Last played"],
  ["c-state", "State"],
  ["c-grant", "Source"],
  ["c-devb", "Dev build"],
];

/* Each theme is a palette in the stylesheet, named by its `data-theme` value.
   Adding another is a block of tokens there and a line here. "" follows the
   system, and keeps following it as the system changes.

   Up here with the other constants, not down beside initTheme: the init calls
   run before this module finishes evaluating, and a `const` declared below
   them cannot be read from one — the same trap the staged panel hit. */
/* Light first, then dark, then the two that are neither about lightness.
   Adding one is a palette in the stylesheet and a line here. */
const THEMES = [
  ["", "System"],
  ["light", "Light"],
  ["paper", "Paper"],
  ["dark", "Dark"],
  ["midnight", "Midnight Blue"],
  ["ember", "Ember"],
  ["forest", "Forest"],
  ["forest-deep", "Forest (deep)"],
  ["terminal", "Terminal"],
  ["contrast", "High contrast"],
];

/* Everything is sized in rem, so the root size is the size of the page. Kept
   inside a range that still lays out: below 11 the tables crowd, above 24 the
   two-column panel has nowhere to go. */
const FONT_MIN = 11;
const FONT_MAX = 24;
const FONT_DEFAULT = 16;

/* When the page checks whether a newer build has been published. Up here with
   the other constants because initUpdates runs before this module has finished
   evaluating, and a `const` further down would still be in its dead zone. */
const UPDATE_FIRST = 45_000;
const UPDATE_EVERY = 15 * 60_000;

/* Build history orders. `list` arrives newest-first from the store. */
const BUILD_SORTS = {
  newest: (a, b) => b.createdAt - a.createdAt,
  oldest: (a, b) => a.createdAt - b.createdAt,
  buildDown: (a, b) => Number(b.versionCode) - Number(a.versionCode),
  buildUp: (a, b) => Number(a.versionCode) - Number(b.versionCode),
  released: (a, b) =>
    Number(Boolean(b.channels.length)) - Number(Boolean(a.channels.length)) ||
    b.createdAt - a.createdAt,
};

const BUILD_SORT_LABELS = [
  ["released", "Released first"],
  ["newest", "Newest first"],
  ["oldest", "Oldest first"],
  ["buildDown", "Build high to low"],
  ["buildUp", "Build low to high"],
];

/* ---------- sorting ---------- */

/* Sorts read the same values the row displays: a checked app sorts on what the
   store just reported, an unchecked store result on its release date. */
const dateOf = (app) =>
  results.get(keyOf(app))?.latest?.releasedAt ??
  primaryOf(app)?.releasedAt ??
  app.releasedAt ??
  "";

/** "$6.99" -> 6.99. Pre-orders and coming-soon carry no price at all. */
function priceOf(app) {
  if (!app.price) return null;
  const n = Number(String(app.price).replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** Entries with nothing to sort on sink to the bottom whichever way it runs. */
function nullsLast(read, dir, compare) {
  return (a, b) => {
    const x = read(a);
    const y = read(b);
    if (x == null && y == null) return a.name.localeCompare(b.name);
    if (x == null) return 1;
    if (y == null) return -1;
    return dir * compare(x, y) || a.name.localeCompare(b.name);
  };
}

const blankToNull = (read) => (app) => read(app) || null;

/** Both directions of a text sort, as `<name>Az` and `<name>Za`. */
const alphabetical = (name, read) => ({
  [`${name}Az`]: nullsLast(read, 1, (x, y) => x.localeCompare(y)),
  [`${name}Za`]: nullsLast(read, -1, (x, y) => x.localeCompare(y)),
});

const SORTS = {
  /* The order the store returned — its own relevance ranking. A comparator that
     never reorders keeps it, since Array.prototype.sort is stable. */
  relevance: () => 0,
  az: (a, b) => a.name.localeCompare(b.name),
  za: (a, b) => b.name.localeCompare(a.name),
  newest: nullsLast(blankToNull(dateOf), 1, (x, y) => y.localeCompare(x)),
  oldest: nullsLast(blankToNull(dateOf), -1, (x, y) => y.localeCompare(x)),
  priceUp: nullsLast(priceOf, 1, (x, y) => x - y),
  priceDown: nullsLast(priceOf, -1, (x, y) => x - y),
  /* Entitlements only: what the library reports and the store does not. Each
     sorts on the words the column shows, and ties fall back to the name. */
  used: nullsLast((app) => app.lastUsed ?? null, 1, (x, y) => y - x),
  unused: nullsLast((app) => app.lastUsed ?? null, -1, (x, y) => y - x),
  ...alphabetical("state", (app) => (app.state ? words(app.state) : null)),
  ...alphabetical("source", (app) => (app.owned ? grantLabel(app.grant) : null)),
  ...alphabetical("device", (app) =>
    deviceName(app.platform)
  ),
};

const sorted = (list, mode) => [...list].sort(SORTS[mode] ?? SORTS.az);

const el = {
  rows: document.getElementById("rows"),
  empty: document.getElementById("empty"),
  count: document.getElementById("count"),
  q: document.getElementById("q"),
  hmd: document.getElementById("hmd"),
  sort: document.getElementById("sort"),
  searchGo: document.getElementById("searchGo"),
  checkAll: document.getElementById("checkAll"),
  binId: document.getElementById("binId"),
  binGo: document.getElementById("binGo"),
  binNote: document.getElementById("binNote"),
  binRow: document.getElementById("binRow"),
  binDownload: document.getElementById("binDownload"),
  tourAgain: document.getElementById("tourAgain"),
  limit: document.getElementById("limit"),
  limitbar: document.querySelector(".limitbar"),

  viewApps: document.getElementById("view-apps"),
  viewWatchlist: document.getElementById("view-watchlist"),
  watchRows: document.getElementById("watchRows"),
  watchEmpty: document.getElementById("watchEmpty"),
  watchCount: document.getElementById("watchCount"),
  watchCheck: document.getElementById("watchCheck"),
  watchMarkAll: document.getElementById("watchMarkAll"),
  watchAuto: document.getElementById("watchAuto"),
  watchButtons: document.getElementById("watchButtons"),
  watchNotify: document.getElementById("watchNotify"),
  notifyLinger: document.getElementById("notifyLinger"),
  notifyTest: document.getElementById("notifyTest"),
  watchThrottle: document.getElementById("watchThrottle"),
  density: document.getElementById("density"),
  ocms: document.getElementById("ocms"),
  ocmsCustom: document.getElementById("ocmsCustom"),
  ocmsVer: document.getElementById("ocmsVer"),
  ocmsCode: document.getElementById("ocmsCode"),
  ocmsInc: document.getElementById("ocmsInc"),
  watchBadge: document.getElementById("watchBadge"),
  toasts: document.getElementById("toasts"),
  setupOverlay: document.getElementById("setupOverlay"),
  setupSections: document.getElementById("setupSections"),
  setupPanels: document.getElementById("setupPanels"),
  setupData: document.getElementById("setupData"),
  setupExtras: document.getElementById("setupExtras"),
  avatarsGo: document.getElementById("avatarsGo"),
  avatarsCount: document.getElementById("avatarsCount"),
  avatarsGrid: document.getElementById("avatarsGrid"),
  setupSave: document.getElementById("setupSave"),
  setupAll: document.getElementById("setupAll"),
  openSetup: document.getElementById("openSetup"),
  viewOrgs: document.getElementById("view-orgs"),
  viewDefault: document.getElementById("view-default"),
  viewDevices: document.getElementById("view-devices"),
  viewUpdater: document.getElementById("view-updater"),
  viewNotfound: document.getElementById("view-notfound"),
  notfoundPath: document.getElementById("notfoundPath"),
  viewHome: document.getElementById("view-home"),
  homeBody: document.getElementById("homeBody"),
  viewPeople: document.getElementById("view-people"),
  peopleGo: document.getElementById("peopleGo"),
  peopleQ: document.getElementById("peopleQ"),
  peopleShow: document.getElementById("peopleShow"),
  peopleKind: document.getElementById("peopleKind"),
  peopleHead: document.getElementById("peopleHead"),
  viewExplore: document.getElementById("view-explore"),
  exploreQ: document.getElementById("exploreQ"),
  exploreGo: document.getElementById("exploreGo"),
  exploreShow: document.getElementById("exploreShow"),
  exploreCount: document.getElementById("exploreCount"),
  exploreRows: document.getElementById("exploreRows"),
  exploreEmpty: document.getElementById("exploreEmpty"),
  stickerGo: document.getElementById("stickerGo"),
  viewPhotos: document.getElementById("view-photos"),
  photoGo: document.getElementById("photoGo"),
  photoShow: document.getElementById("photoShow"),
  photoFrom: document.getElementById("photoFrom"),
  photoTo: document.getElementById("photoTo"),
  photoCount: document.getElementById("photoCount"),
  photoGrid: document.getElementById("photoGrid"),
  photoEmpty: document.getElementById("photoEmpty"),
  photoMoreBar: document.getElementById("photoMoreBar"),
  photoMore: document.getElementById("photoMore"),
  creditGo: document.getElementById("creditGo"),
  creditCount: document.getElementById("creditCount"),
  creditRows: document.getElementById("creditRows"),
  creditTable: document.getElementById("creditTable"),
  creditEmpty: document.getElementById("creditEmpty"),
  stickerCount: document.getElementById("stickerCount"),
  stickerGrid: document.getElementById("stickerGrid"),
  peopleCount: document.getElementById("peopleCount"),
  peopleRows: document.getElementById("peopleRows"),
  peopleEmpty: document.getElementById("peopleEmpty"),
  updaterLoad: document.getElementById("updaterLoad"),
  updaterSerials: document.getElementById("updaterSerials"),
  updaterMode: document.getElementById("updaterMode"),
  updaterView: document.getElementById("view-updater"),
  updaterCount: document.getElementById("updaterCount"),
  updaterBody: document.getElementById("updaterBody"),
  updTypes: document.getElementById("updTypes"),
  viewSettings: document.getElementById("view-settings"),
  viewGetapp: document.getElementById("view-getapp"),

  devicesLoad: document.getElementById("devicesLoad"),
  serialToggle: document.getElementById("serialToggle"),
  devicesQ: document.getElementById("devicesQ"),
  devicesSort: document.getElementById("devicesSort"),
  devicesRows: document.getElementById("devicesRows"),
  devicesCount: document.getElementById("devicesCount"),
  devicesEmpty: document.getElementById("devicesEmpty"),
  devicesPresence: document.getElementById("devicesPresence"),
  sharedSection: document.getElementById("sharedSection"),
  sharedRows: document.getElementById("sharedRows"),
  sharedCount: document.getElementById("sharedCount"),

  orgId: document.getElementById("orgId"),
  orgQ: document.getElementById("orgQ"),
  orgPlatform: document.getElementById("orgPlatform"),
  orgSort: document.getElementById("orgSort"),
  orgGo: document.getElementById("orgGo"),
  orgPick: document.getElementById("orgPick"),
  checkOrg: document.getElementById("checkOrg"),
  orgRows: document.getElementById("orgRows"),
  orgCount: document.getElementById("orgCount"),
  orgEmpty: document.getElementById("orgEmpty"),
  defaultHmd: document.getElementById("defaultHmd"),
  defaultTrigger: document.getElementById("defaultTrigger"),
  defaultGo: document.getElementById("defaultGo"),
  checkDefault: document.getElementById("checkDefault"),
  defaultQ: document.getElementById("defaultQ"),
  defaultSort: document.getElementById("defaultSort"),
  defaultRows: document.getElementById("defaultRows"),
  defaultCount: document.getElementById("defaultCount"),
  defaultEmpty: document.getElementById("defaultEmpty"),
  viewPlus: document.getElementById("view-plus"),
  plusGo: document.getElementById("plusGo"),
  checkPlus: document.getElementById("checkPlus"),
  plusQ: document.getElementById("plusQ"),
  plusPick: document.getElementById("plusPick"),
  plusOthers: document.getElementById("plusOthers"),
  plusOtherRows: document.getElementById("plusOtherRows"),
  plusSort: document.getElementById("plusSort"),
  plusRows: document.getElementById("plusRows"),
  plusCount: document.getElementById("plusCount"),
  plusEmpty: document.getElementById("plusEmpty"),
  viewWishlist: document.getElementById("view-wishlist"),
  wishGo: document.getElementById("wishGo"),
  wishQ: document.getElementById("wishQ"),
  wishSort: document.getElementById("wishSort"),
  checkWish: document.getElementById("checkWish"),
  wishRows: document.getElementById("wishRows"),
  wishCount: document.getElementById("wishCount"),
  wishEmpty: document.getElementById("wishEmpty"),
  wishMoreBar: document.getElementById("wishMoreBar"),
  wishMore: document.getElementById("wishMore"),
  viewStore: document.getElementById("view-store"),
  storeHmd: document.getElementById("storeHmd"),
  storeView: document.getElementById("storeView"),
  storeGo: document.getElementById("storeGo"),
  storeSection: document.getElementById("storeSection"),
  storeQ: document.getElementById("storeQ"),
  storeSort: document.getElementById("storeSort"),
  checkStore: document.getElementById("checkStore"),
  storeRows: document.getElementById("storeRows"),
  storeCount: document.getElementById("storeCount"),
  storeEmpty: document.getElementById("storeEmpty"),
  storeMoreBar: document.getElementById("storeMoreBar"),
  storeMore: document.getElementById("storeMore"),
  viewHeadset: document.getElementById("view-adb"),
  viewCompanion: document.getElementById("view-companion"),
  adbUsb: document.getElementById("adbUsb"),
  adbAddr: document.getElementById("adbAddr"),
  adbPairAddr: document.getElementById("adbPairAddr"),
  adbPairCode: document.getElementById("adbPairCode"),
  adbPair: document.getElementById("adbPair"),
  adbTcpip: document.getElementById("adbTcpip"),
  adbWireless: document.getElementById("adbWireless"),
  adbDisconnect: document.getElementById("adbDisconnect"),
  adbState: document.getElementById("adbState"),
  adbCount: document.getElementById("adbCount"),
  adbQ: document.getElementById("adbQ"),
  adbSort: document.getElementById("adbSort"),
  adbRows: document.getElementById("adbRows"),
  adbEmpty: document.getElementById("adbEmpty"),
  dgQ: document.getElementById("dgQ"),
  dgRefresh: document.getElementById("dgRefresh"),
  dgSite: document.getElementById("dgSite"),
  dgSignIn: document.getElementById("dgSignIn"),
  dgSignInBtn: document.getElementById("dgSignInBtn"),
  dgBody: document.getElementById("dgBody"),
  dgCount: document.getElementById("dgCount"),
  dgApps: document.getElementById("dgApps"),
  dgShowAll: document.getElementById("dgShowAll"),
  dgMore: document.getElementById("dgMore"),
  dgMoreH: document.getElementById("dgMoreH"),
  dgSide: document.getElementById("dgSide"),
  dgAddRepo: document.getElementById("dgAddRepo"),
  dgDetail: document.getElementById("dgDetail"),
  dgSignOut: document.getElementById("dgSignOut"),
  dgAppUpdate: document.getElementById("dgAppUpdate"),
  dgTabs: document.querySelectorAll("[data-dg-tab]"),
  dgBackups: document.getElementById("dgBackups"),
  dgBackupsCount: document.getElementById("dgBackupsCount"),
  dgBackupApps: document.getElementById("dgBackupApps"),
  dgBackupDetail: document.getElementById("dgBackupDetail"),
  dgAddApk: document.getElementById("dgAddApk"),
  dgBackupsEmpty: document.getElementById("dgBackupsEmpty"),
  dgHistory: document.getElementById("dgHistory"),
  dgHistoryRows: document.getElementById("dgHistoryRows"),
  dgHistoryEmpty: document.getElementById("dgHistoryEmpty"),
  dgHistoryClear: document.getElementById("dgHistoryClear"),
  adbOut: document.getElementById("adbOut"),

  settingsForm: document.getElementById("settingsForm"),
  token: document.getElementById("token"),
  acToken: document.getElementById("acToken"),
  frlToken: document.getElementById("frlToken"),
  frlSnippet: document.getElementById("frlSnippet"),
  copyFrlSnippet: document.getElementById("copyFrlSnippet"),
  frlSnippetOut: document.getElementById("frlSnippetOut"),
  updToken: document.getElementById("updToken"),
  getUpdToken: document.getElementById("getUpdToken"),
  updTokenOut: document.getElementById("updTokenOut"),
  saveTokens: document.getElementById("saveTokens"),
  tokensOut: document.getElementById("tokensOut"),
  relay: document.getElementById("relay"),
  testBtn: document.getElementById("testBtn"),
  clearBtn: document.getElementById("clearBtn"),
  exportTokens: document.getElementById("exportTokens"),
  importTokens: document.getElementById("importTokens"),
  importTokensFile: document.getElementById("importTokensFile"),
  settingsOut: document.getElementById("settingsOut"),
  images: document.getElementById("images"),
  details: document.getElementById("details"),
  devDownloads: document.getElementById("devDownloads"),
  obb: document.getElementById("obb"),
  autoOwned: document.getElementById("autoOwned"),
  autoDlc: document.getElementById("autoDlc"),
  autoPlaytime: document.getElementById("autoPlaytime"),
  autoBackups: document.getElementById("autoBackups"),
  wide: document.getElementById("wide"),
  motion: document.getElementById("motion"),
  motionSpeed: document.getElementById("motionSpeed"),
  fontSize: document.getElementById("fontSize"),
  store: document.getElementById("store"),
  log: document.getElementById("log"),
  logField: document.getElementById("logField"),
  logBox: document.getElementById("logBox"),
  logClear: document.getElementById("logClear"),
  cols: document.getElementById("cols"),
  defView: document.getElementById("defView"),
  defHmd: document.getElementById("defHmd"),
  defSort: document.getElementById("defSort"),
  defMineSort: document.getElementById("defMineSort"),
  defBuildSort: document.getElementById("defBuildSort"),
  defTrigger: document.getElementById("defTrigger"),
  useLocal: document.getElementById("useLocal"),
  relayNote: document.getElementById("relayNote"),


  viewMine: document.getElementById("view-mine"),
  mineRows: document.getElementById("mineRows"),
  mineCount: document.getElementById("mineCount"),

  viewPurchases: document.getElementById("view-purchases"),
  viewCredit: document.getElementById("view-credit"),
  viewAvatar: document.getElementById("view-avatar"),
  avatarLoad: document.getElementById("avatarLoad"),
  avatarQ: document.getElementById("avatarQ"),
  avatarFacts: document.getElementById("avatarFacts"),
  avatarCount: document.getElementById("avatarCount"),
  avatarRows: document.getElementById("avatarRows"),
  avatarEmpty: document.getElementById("avatarEmpty"),
  purchasesLoad: document.getElementById("purchasesLoad"),
  purchasesMore: document.getElementById("purchasesMore"),
  purchasesMoreBar: document.getElementById("purchasesMoreBar"),
  purchasesShowPay: document.getElementById("purchasesShowPay"),
  purchasesQ: document.getElementById("purchasesQ"),
  purchasesRows: document.getElementById("purchasesRows"),
  purchasesCount: document.getElementById("purchasesCount"),
  purchasesEmpty: document.getElementById("purchasesEmpty"),
  mineEmpty: document.getElementById("mineEmpty"),
  mineQ: document.getElementById("mineQ"),
  mineSort: document.getElementById("mineSort"),

  viewWorlds: document.getElementById("view-worlds"),
  worldQ: document.getElementById("worldQ"),
  worldLookup: document.getElementById("worldLookup"),
  worldLookupGo: document.getElementById("worldLookupGo"),
  worldLookupNote: document.getElementById("worldLookupNote"),
  worldSort: document.getElementById("worldSort"),
  worldLoad: document.getElementById("worldLoad"),
  worldMore: document.getElementById("worldMore"),
  worldMoreBar: document.getElementById("worldMoreBar"),
  worldTabs: document.getElementById("worldTabs"),
  worldShelf: document.getElementById("worldShelf"),
  worldShelfGo: document.getElementById("worldShelfGo"),
  creatorQ: document.getElementById("creatorQ"),
  creatorFind: document.getElementById("creatorFind"),
  creatorPick: document.getElementById("creatorPick"),
  creatorGo: document.getElementById("creatorGo"),
  creatorNote: document.getElementById("creatorNote"),
  worldCount: document.getElementById("worldCount"),
  worldRows: document.getElementById("worldRows"),
  worldEmpty: document.getElementById("worldEmpty"),

  theme: document.getElementById("theme"),
  dgTheme: document.getElementById("dgTheme"),
  navLinks: document.querySelectorAll(".nav a[data-view]"),
  navGroups: document.querySelectorAll(".navgroup"),

  libButtons: document.querySelectorAll("#view-mine [data-lib]"),
};

/** id -> { state, latest, error } */
/* Watchlist storage keys live up here, not beside the watchlist code below:
   the first applyView() runs during module setup (above the init block) and can
   render the Watchlist screen on a deep link, so these must be initialized
   before then (the init-order rule in CLAUDE.md). */
const WATCH_KEY = "metadb.watchlist";
const WATCH_LAST_KEY = "metadb.watchLast";
/* Same reason as WATCH_KEY: the home dashboard (renderHome) reads these, and the
   first applyView() can render /home on a deep link during module setup — before a
   const declared down beside their own code would exist. Declared up here so that
   deep-link render does not hit their temporal dead zone (and silently read empty). */
const RECENT_KEY = "metadb.recentApps";
const RECENT_MAX = 12;
const REPOS_KEY = "metadb.githubRepos";
/* App ids whose icon we have already tried to fetch this visit (watchlist and home
   dashboard), so a re-render does not ask again. Up here for the same init-order
   reason as the keys above. */
const iconTried = new Set();
/* App id -> icon URL fetched by ID this visit (appIcon), for any row whose list query
   carried no art. Every app-icon render reads it first (appArt), so a fetched icon
   sticks across redraws instead of vanishing on the next render. */
const iconCache = new Map();
/* The home dashboard's account card: who the token belongs to and when the account
   was last in VR, fetched once per token when the dashboard is opened signed in.
   Up here for the init-order rule — renderHome runs during setup on a /home link. */
let homeAccount = { token: null, loading: false };
/* The account's email and ID on the dashboard stay hidden until asked for ("email",
   "id"); once shown, each stays shown for the visit, through redraws. */
const homeShown = new Set();
/* Guard against hammering the store on quick reloads while still checking on
   essentially every visit. "Check now" ignores it. */
const WATCH_THROTTLE = 15 * 60 * 1000;

const results = new Map();

/** id -> the store's own listing, filled in by a check. */
const listings = new Map();

/* App ID -> the artwork on its store page, once it has been asked for. Filled
   in by a check that fetched the offer, or by Show more images itself. */
const media = new Map();

/* Binary ID -> its OBB's binary ID, gathered per release channel when the
   setting is on. Binary IDs are unique store-wide, so one map serves every
   app and a build found through one channel stays found. */
const obbs = new Map();

/* App ID -> its reviews once the Reviews tab has fetched them:
   { summary, reviews: [...], cursor, sort }. Kept so the tab comes back filled
   after a redraw, and so re-sorting keeps the summary rather than refetching
   it. The summary is one fetch per app; the list refetches on a sort change. */
const reviewCache = new Map();

/* App ID -> its add-ons once the Add-ons tab has fetched them:
   { items, total, cursor }. Paged a chunk at a time. */
const addonsCache = new Map();

/* App ID -> its achievements and this account's progress once fetched. */
const achCache = new Map();

/* App ID -> its leaderboards once the Leaderboards tab has fetched them:
   { boards: [{ id, title }], board, view, shown } — `shown` is the last
   leaderboardEntries answer, for the board and view picked. */
const lbCache = new Map();

/* App ID -> its developer posts once the Posts tab has fetched them. */
const postsCache = new Map();

/* App ID -> Map(versionCode -> {version, notes}) once the Builds tab's Release
   notes button has fetched them. */
const relNotesCache = new Map();

/* Release-channel IDs already looked up, so a re-check of the same app never
   fires the same channel query twice. */
const obbChecked = new Set();

/** Why the last OBB lookup came back with nothing, when it did. */
let obbNote = "";
const open = new Set();


/* The People screen: who you follow and who follows you, and the counts above it.
   Fetched on Get people only. Up here for the init-order rule (a /people link draws
   the screen during setup). */
const peopleState = { lists: {}, counts: null, loading: false };
/* Which person rows are open, and each one's mini profile once asked for. */
const peopleOpen = new Set();
const personInfo = new Map();
/* Search everything: the last search and what came back. */
const exploreState = { query: "", result: null, loading: false, note: "" };
/* Search everything: which movie / TV rows are open, and each one's details. */
const mediaOpen = new Set();
const mediaInfo = new Map();
/* An app's Revisions table: which revisions are open, and each one's details
   ({ loading } | { data, prev } | { note }), kept for the visit. */
const revOpen = new Set();
const revInfo = new Map();
const EXPLORE_KINDS = [
  ["apps", "App"],
  ["movies", "Movie"],
  ["series", "TV series"],
  ["sports", "Sports event"],
  ["xbox", "Xbox cloud game"],
  ["people", "Person"],
  ["events", "Event"],
  ["websites", "Website"],
];
/* The Photos screen: what has loaded, the next page's cursor. */
const photoState = { items: [], cursor: null, loading: false, asked: false, note: "" };
/* An app's store traits (GetAppTaxonomy), per app: { loading } | { list } | { note }. */
const traitInfo = new Map();
/* Each list on the People screen: what fetches it, and what to say when it is empty. */
const PEOPLE_KINDS = {
  follows: { load: () => peopleList(), what: "who you follow and who follows you", none: "You don't follow anyone yet, and nobody follows you." },
  requests: { load: () => peopleRequests(), what: "who has asked to follow you", none: "No one has asked to follow you." },
  met: { load: () => peopleRecentlyMet(), what: "the people you recently met in a world or app", none: "You haven't met anyone recently." },
  suggested: { load: () => peopleSuggested(), what: "people you may know", none: "The store has no suggestions for you right now." },
  nearby: {
    load: () => peopleNearby(),
    what: "who is in your lobby now",
    none: "No one else is in your lobby. This list fills while you are in a lobby on the headset.",
  },
  chats: { load: () => peopleChats(), what: "your chats", none: "You have no chats." },
};

/** What the account owns, once it has been asked for. */
let mineList = [];
let mineNote = "";
let mineAsked = false;
let mineLoading = false;

/* The account's registered headsets, once asked for. Declared up here (not beside
   the devices functions) because initDevices runs during module setup, before a
   `let` further down would have initialized. */
let deviceList = [];
let devicesLoading = false;
let devicesAsked = false;
let devicesNote = "";
/* The headset fetch in flight, so anything else that needs the list while it
   is loading — playtime and backups can start together — waits for the same
   one rather than reading an empty list. */
let devicesPromise = null;

/* Purchases screen state (declared up here for the same reason as the devices
   state: initPurchases runs during module setup). `accountId` is the payment
   account the first page returns, which Load more pages by. */
let purchasesState = { orders: [], accountId: null, cursor: null, asked: false, loading: false, note: "" };
/* Avatar screen state, up here for the same reason: initAvatar runs during
   module setup. */
let avatarState = { data: null, asked: false, loading: false, note: "" };
/* The parts opened to their settings table, by name. */
const avatarOpen = new Set();
/* Payment methods (card type + last4) are sensitive, so they are masked until
   asked for — like the headset serials. */
let showPayment = false;

/* Serials identify a specific headset, so they are masked until asked for. The
   filter box still searches the real value either way. */
let showSerials = false;

/* Serial -> { allowed, enabled } from the store, "loading" while asked, or
   { error } when it would not say. Read for each owned headset on Get devices. */
const ptcStatus = new Map();

/* A headset row opens into a panel the way an app row does: these keep which
   serials are expanded and which tab each panel is on, so a redraw (a filter, a
   PTC read) rebuilds the open panel on the tab it was on. Declared up here, not
   beside the devices functions, for the same TDZ reason as the rest of the
   devices state — initDevices runs during module setup. */
const devicesOpen = new Set();
const devicesPanelTab = new Map(); // serial -> "overview" | "ptc"
/* The Updater screen's results, by section ("os" | "build"):
   { busy: label while checking, runs: [{ label, json?, error? }] }. Up
   here for the same reason: initUpdater runs during module setup. */
const updResults = new Map();
/* The Specific build finder while it counts up: what it has tried and found. */
const updFind = { running: false, stop: false, error: "", note: "", lastError: "", tried: 0, total: 0, skipped: 0, errors: 0,
  found: [], done: new Set(), current: "" };

/* The default-apps list for the headset/trigger last fetched. Ordinary store
   apps, so they render through the same row code as every other tab. Declared
   up here with the devices state for the same reason. */
let defaultList = [];
let defaultLoading = false;
let defaultAsked = false;
let defaultNote = "";

/* The Horizon+ games, fetched whole by their button and then filtered and
   sorted in place, like the default apps. */
const plusState = { rows: [], others: [], sections: [], asked: false, loading: false, note: "" };

/* The store front: the sections the store picked for one headset, and the apps
   of the section on show, a page at a time. `front` is what Get store fetched
   ({ views, viewId, sections }); `charts` are that headset's top charts, which
   page like sections; `hmd` is the headset they were fetched for, so a section
   is always asked of the store that listed it. */
const storeState = {
  front: null, charts: [], hmd: null, section: null,
  rows: [], cursor: null,
  asked: false, loading: false, note: "",
};

/* The account's wishlist, a page at a time, then filtered and sorted in place. */
const wishState = { rows: [], cursor: null, asked: false, loading: false, note: "" };

/* When the account was last active in VR, fetched alongside Get devices. */
const presenceState = { data: null, note: "" };

/* The connected headset, and what it has installed. Declared up here with the
   rest of the tab state because initHeadset runs during module setup. */
let adb = null;
/* What the headset reported, before the store has anything to say about it. The
   rows are derived from this and the library together, so the list can be
   fetched before the entitlements arrive and still fill in when they do. */
let adbInstalled = [];
let adbApps = [];
/* Inside the headset app: what is installed that the store has no entry for,
   and whether the installed list has been read yet. */
let adbSide = [];
let headsetAsked = false;
/* Package name -> what the store called it (null: asked, and it had no answer). */
const packageAnswers = new Map();
/* Every list redraws on every renderAll, and a filter keystroke on one screen
   used to rebuild the 1,000-row library on another. A list on a hidden screen
   is only marked stale by buildRows, and applyView redraws it when its screen
   comes up. Up here because the first applyView() runs during setup. */
const staleTables = new Set();
/* A pending renderSoon() from a filter box. */
let renderTimer = 0;
/* Each search takes a number; a reply that comes back after a newer search has
   started (the box cleared, the headset changed) is dropped instead of drawn. */
let searchSeq = 0;
/* The question on screen, if any. There is one dialog, so a second question
   answers the first with "no" rather than leaving its caller waiting forever. */
let dialogPending = null;
let dialogReturnFocus = null;
/* The Downgrade layout's own state. Up here, not beside its functions: the
   first applyView() runs during setup and opens it straight away. */
/* Get the app: where the APK and its version file are, and whether the version
   has been read. Up here because the first applyView() can open that screen. */
const APP_APK = new URL("downloads/MetaDB.apk", document.baseURI).href;
const APP_INFO = new URL("downloads/MetaDB.json", document.baseURI).href;
let appInfoAsked = false;
/* Inside the app: a newer MetaDB, once the update check has found one. */
let appUpdate = null;
let appUpdateNoticed = false;
/* Store names and art for packages the library does not cover: a store app
   put on from an APK, or brought in with + Add APK. Asked once per package and
   kept across visits; null marks a package the store does not know. */
const STORE_ART_KEY = "metadb.storeArt";
const storeArt = (() => {
  try {
    return new Map(Object.entries(JSON.parse(localStorage.getItem(STORE_ART_KEY)) ?? {}));
  } catch {
    return new Map();
  }
})();
let storeArtAsking = false;
/* A shared link being put back: the search it runs must not rewrite the link. */
let restoringRoute = false;
/* The address is a path — /apps/<id>/builds, /search/<words> — read by the "links"
   section further down; what has to exist before the init block runs is here. */
const PANEL_TABS = ["store", "builds", "reviews", "posts", "addons", "achievements", "leaderboards", "cloud", "mine"];
const VIEWS = ["home", "apps", "search", "mine", "purchases", "credit", "wishlist", "people", "photos", "explore", "watchlist", "avatar", "devices", "updater", "worlds", "orgs", "default",
  "plus", "store", "adb", "companion", "settings", "getapp", "downgrade"];
/* Screens still being built: no nav link, and their address shows the 404 screen.
   The code stays; take a screen out of here (and put its nav link back) to open it. */
const WIP_VIEWS = [];
/* Screens that share one menu entry, shown as tabs under one heading. Each tab is
   still its own screen with its own address (/purchases, /updater, /plus), and
   each can be switched off on its own in the setup guide. The menu link is the
   one carrying data-views; it goes to the first tab still switched on. */
const SCREEN_GROUPS = [
  { name: "Store", views: [["store", "Store front"], ["plus", "Horizon+"]] },
  { name: "Headsets", views: [["devices", "Your headsets"], ["updater", "Updater"]] },
  { name: "Library", views: [["mine", "Entitlements"], ["purchases", "Purchases"], ["credit", "Store credit"], ["wishlist", "Wishlist"]] },
];
/* The last search on Apps and games, so closing the app opened from it goes back to it. */
let routeSearch = "";
const routeView = () => {
  const v = routeParts()[0] ?? "";
  return v === "search" ? "apps" : v;
};
/* Old links — #settings, #apps?q=…, and the #downgrade / #settings the headset app
   returns to after sign-in — become the paths they mean, before anything reads them.
   A # that names no screen is a place on the page, and is left alone. */
(() => {
  const [view, query] = location.hash.replace(/^#/, "").split("?");
  if (!VIEWS.includes(view)) return;
  const p = new URLSearchParams(query ?? "");
  const path = pathFor({
    view,
    q: p.get("q"),
    app: p.get("app"),
    tab: p.get("tab"),
    world: p.get("world"),
    org: p.get("org"),
  });
  history.replaceState(history.state, "", path + location.search);
})();
/* Packages whose art was asked for this visit. A miss is kept, but asked again
   on the next visit rather than never. */
const storeArtTried = new Set();
const dgState = { tab: "apps", loaded: false, loading: false, note: "", selected: null, builds: new Map(), backups: [], backupSel: null, more: [], releases: new Map() };
let adbBusy = false;

/* The keys (store id or package name) of everything the account owns, so the
   search and Meta lists can flag a row without walking the whole library each
   time. Rebuilt from ownedAcross at the top of every render. */
let ownedKeys = new Set();

/* Everything the account owns, across every library loaded this session (Quest and
   PC), keyed by keyOf. The Entitlements screen still shows one library at a time
   (mineList), but owned-marking and headset resolution read this, so a PC-only or
   Quest-only title is flagged whichever library happens to be on screen. Up here
   for the init-order rule, like ownedKeys. */
let ownedAcross = new Map();
/* The libraries ("quest", "pc") being fetched right now, so the dashboard can say
   "Loading…" instead of offering a load that the owned-apps setting already started. */
const ownedLoading = new Set();

/** Which library is on screen — "quest", "pc" or "expired". */
let mineKind = "quest";

/* App ID -> { current, channels } from the account's release-channel query,
   filled in by a single Check this app (never by a sweep). */
const myChannels = new Map();

/* The account's playtime and cloud backups, for the Entitlement tab of an
   opened app. Each keeps what it last fetched, whether it has been asked,
   whether it is waiting, why it failed if it did, and the fetch in flight so a
   second ask joins it. Declared up here for the same TDZ reason as the devices
   state. */
const playState = { rows: [], asked: false, loading: false, note: "", promise: null };
const backupState = { rows: [], asked: false, loading: false, note: "", promise: null };

/* App ID -> its backup settings once asked for: { loading } while asking, then
   { rules: { enabled, excluded } } or { error }. One request per app, on its button. */
const backupRulesCache = new Map();

/* Backup id -> its download details once asked for (FetchUserCloudBackup):
   { loading } while asking, then { detail } (open) or { error }. Absent = closed. */
const backupDetailCache = new Map();

/* The in-app purchases the account owns, by app ID, for the DLC section of an
   opened entitlement. One library-wide fetch, the first time a panel wants it. */
const iapState = { rows: [], byApp: new Map(), asked: false, loading: false, note: "", promise: null };

/* Columns in the entitlements list: the store's eight, its own three, and DLC. */
const ROW_SPAN = { mine: 12 };

/* What an opened app's panel remembers between renders: the library-name
   fetch in flight, and which tab each panel was left on. */
const layoutState = {
  names: null,
  panelTabs: new Map(),
  /* App IDs whose release channels the Entitlement tab has asked for, and why
     the store refused, when it did. */
  channelAsked: new Set(),
  channelErrors: new Map(),
};

/* One build's details (AppBinaryCombinedQuery), by "appId:versionCode", so a
   build opened twice asks once. */
const buildInfo = new Map();

/* Worlds: which rows are open, world ID -> { loading, data, note }, and the
   worlds looked up by ID this visit, newest first. */
const worldOpen = new Set();
const worldInfo = new Map();
let worldLookups = [];
/* World ID -> { beta, streamable }, or "loading", asked for when a world opens. */
const worldFlagInfo = new Map();

const worldState = { rows: [], count: 0, asked: false, loading: false, note: "" };
/* The Worlds screen's paged lists — Top worlds and Creator — each with the
   cursor for its next page and how to fetch it, and which tab is on. */
const shelfState = { rows: [], cursor: null, label: "", fetchPage: null, asked: false, loading: false, note: "" };
const creatorState = { rows: [], cursor: null, label: "", fetchPage: null, asked: false, loading: false, note: "" };
let worldTab = "top";

/* App ID -> the Quest library's record, so the Entitlement tab can say whether
   the account owns an app. Fetched once per token — read it through library(),
   which forgets another account's copy — with the reason when the fetch failed,
   so a failure does not read as "not in your library". */
let libraryNames = null;
let libraryToken = null;
let libraryError = "";

/* The app whose panel is filling the window, if any. Declared up here with the
   rest of the state because applyView runs before the module finishes
   evaluating, and reaching a later `let` from there is a TDZ error. */
let stagedApp = null;
/* Which list the staged app was opened from, so its panel opens on the same
   tab it would in the row. */
let stagedScope = null;

/** What the Apps and games table is currently showing. */
let listing = [];
let listingNote = "";
/* Why a search came back empty, in plain words, when the store refused it; shown as
   the list's empty message (in warn colour) instead of "No apps matched." */
let listingError = "";
let searching = false;

/* The guided tour in progress, if any. Up here for the same TDZ reason:
   applyView asks about it while the module is still evaluating. */
let tour = null;

initTheme();
initFontSize();
initMotion();
applyDensity();
initStage();
initNav();
initSearchBar();
initViews();
initSettings();
initOrgs();
/* The Show picker lives in the Apps controls row, beside what it limits. */
el.viewApps?.querySelector(".controls")?.append(el.limitbar);
initPeople();
initExplore();
initBackupReader();
initPhotos();
initCredit();
initRevisions();
initDevices();
initUpdater();
initPurchases();
initAvatar();
initAccountTabs();
initDefault();
initPlus();
initStore();
initWishlist();
initWatch();
initSetup();
initHeadset();
initDowngrade();
initGetApp();
initDirectDownload();
initTour();
initColumns();
/* The headset list has to exist before the defaults can select within it. */
fillHmdPicker();
initDefaults();
initUpdates();

/* ---------- new builds ----------
   A page left open on a tab for a week goes on running whatever it loaded that
   day, and there is nothing a deploy can do to reach it. So the page asks: it
   re-fetches its own HTML now and then and compares the ?v= on the stylesheet
   with the one it was itself loaded with. That number already changes on every
   deploy — it is the cache buster — so there is no build stamp to remember to
   update.

   Finding a new one it reloads, but only when that cannot lose anything: with
   the tab in the background, or with nothing typed into and no app expanded.
   Otherwise it says so and leaves the choice alone. */

function loadedBuild() {
  const link = document.querySelector('link[rel="stylesheet"][href*="style.css"]');
  return link?.getAttribute("href").match(/[?&]v=(\d+)/)?.[1] ?? null;
}

async function publishedBuild() {
  /* The home page, not this path: /apps/… is a link, not where the page lives. */
  const res = await fetch(document.baseURI, { cache: "no-store" });
  if (!res.ok) return null;
  return (await res.text()).match(/style\.css\?v=(\d+)/)?.[1] ?? null;
}

/** Nothing in progress that a reload would throw away. */
function safeToReload() {
  /* An install, save or backup in the headset app reports its progress to this
     page, so it is never reloaded from under one — hidden or not. */
  if (appInstalls.size) return false;
  if (document.hidden) return true;
  if (stagedApp) return false;
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return false;
  return true;
}

let lastUpdateCheck = 0;

async function checkForUpdate() {
  /* Returning to the tab triggers this, so a burst of tab-switching could fetch
     the HTML over and over. At most once a minute is plenty for a build check. */
  const now = Date.now();
  if (now - lastUpdateCheck < 60_000) return;
  lastUpdateCheck = now;
  /* The headset app's own version rides along: same moment, its own file. */
  if (IN_APP) checkAppUpdate();

  const mine = loadedBuild();
  if (!mine) return;

  let live = null;
  try {
    live = await publishedBuild();
  } catch {
    /* offline, or opened from disk — nothing to do either way */
    return;
  }
  if (!live || live === mine) return;

  /* Reloading once per new build at most. If the reload comes back still on the
     old build — a proxy holding the HTML, say — the page asks rather than
     spinning. */
  let already = null;
  try {
    already = sessionStorage.getItem("metadb.reloadedFor");
  } catch {}

  if (already !== live && safeToReload()) {
    try {
      sessionStorage.setItem("metadb.reloadedFor", live);
    } catch {}
    location.reload();
    return;
  }
  showUpdateNotice();
}

let updateAsked = false;

function showUpdateNotice() {
  /* Downgrade hides the page the notice goes on, so there it asks instead, once. */
  if (document.documentElement.classList.contains("layout-dg")) {
    if (updateAsked || appInstalls.size || !document.getElementById("uiDialog").hidden) return;
    updateAsked = true;
    uiConfirm({
      title: "MetaDB has been updated",
      text: "Reload to use the new version. Your sign-in, settings and backups stay as they are.",
      yes: "Reload",
      no: "Later",
    }).then((go) => go && location.reload());
    return;
  }
  if (document.getElementById("updateNote")) return;

  const note = document.createElement("p");
  note.id = "updateNote";
  note.className = "notice notice--update";
  note.innerHTML =
    'A newer version of this page has been published. ' +
    '<button type="button" class="linkbtn">Reload to get it</button>';
  note.querySelector("button").addEventListener("click", () => location.reload());
  document.querySelector(".wrap").prepend(note);
}

function initUpdates() {
  setTimeout(checkForUpdate, UPDATE_FIRST);
  setInterval(checkForUpdate, UPDATE_EVERY);
  /* Coming back to the tab is the moment a reload costs least and is most
     likely to be wanted. */
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkForUpdate();
  });
}

/* ---------- theme ---------- */

function systemTheme() {
  /* An engine too old to report either (the Quest 1's) gets dark, as in index.html. */
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const reports = dark || window.matchMedia("(prefers-color-scheme: light)").matches;
  return dark || !reports ? "dark" : "light";
}

/**
 * The page's root text size, which everything else is measured from.
 *
 * Applied on the way in as well as on every change, and clamped: a saved value
 * from a hand-edited localStorage should not be able to make the page
 * unreadable, and the box itself accepts anything typed until it is corrected.
 */
function applyFontSize(px) {
  /* Fractions are kept — 15.5 is a real size, and rounding it away was the box
     appearing to ignore what was typed. Two places is enough to stop float
     arithmetic writing 15.500000000000002 into the settings. */
  const size =
    Math.round(
      Math.min(FONT_MAX, Math.max(FONT_MIN, Number(px) || FONT_DEFAULT)) * 100,
    ) / 100;
  document.documentElement.style.setProperty("--font", `${size}px`);
  return size;
}

function initFontSize() {
  const size = applyFontSize(loadSettings().fontSize);
  el.fontSize.value = size;

  /* While typing: the page follows every keystroke that reads as a size in
     range, so the number can be judged against the page it is changing. The box
     is left exactly as typed — correcting it here would fight the typing, since
     the first digit of "20" is a 2. Out-of-range keystrokes simply do nothing
     until the field is left. */
  el.fontSize.addEventListener("input", () => {
    const typed = Number(el.fontSize.value);
    if (!el.fontSize.value.trim() || Number.isNaN(typed)) return;
    if (typed < FONT_MIN || typed > FONT_MAX) return;
    saveSettings({ fontSize: String(applyFontSize(typed)) });
  });

  /* On the way out — blur, Enter, the spinner — clamp and tidy, and put the
     corrected number back in the box so what it says is what the page does. */
  el.fontSize.addEventListener("change", () => {
    const applied = applyFontSize(el.fontSize.value);
    el.fontSize.value = applied;
    saveSettings({ fontSize: String(applied) });
  });
}

function initTheme() {
  /* Two pickers, one setting: the site's top bar and the headset app's Downgrade
     bar. Either one changes the theme, and the other follows. */
  const pickers = [el.theme, el.dgTheme].filter(Boolean);
  for (const p of pickers) fillOptions(p, THEMES);

  let saved = "";
  try {
    saved = localStorage.getItem("theme") ?? "";
  } catch {}

  /* A palette that has since been removed falls back to following the system
     rather than leaving the picker showing something that does not exist. */
  el.theme.value = THEMES.some(([value]) => value === saved) ? saved : "";
  for (const p of pickers) p.value = el.theme.value;
  applyTheme();

  for (const picker of pickers) {
    picker.addEventListener("change", () => {
      for (const p of pickers) p.value = picker.value;
      try {
        if (picker.value) localStorage.setItem("theme", picker.value);
        else localStorage.removeItem("theme");
      } catch {}
      applyTheme();
    });
  }

  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => {
      if (!el.theme.value) applyTheme();
    });
}

function applyTheme() {
  document.documentElement.dataset.theme = el.theme.value || systemTheme();
}

/* ---------- motion ---------- */

/* Declarations, not consts: applyView runs before this module has finished
   evaluating, and it asks whether it may animate.

   The reader's own system setting outranks the page's: with reduced motion
   asked for, nothing here animates however the switches are left. Read each
   time rather than once, so changing it mid-session is honoured. */
function animates() {
  return (
    loadSettings().motion &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** How long one of these takes, in ms — the same number the CSS is given. */
function speed() {
  return Number(loadSettings().motionSpeed) || 180;
}

function initMotion() {
  applySpeed();
  el.motionSpeed.value = loadSettings().motionSpeed;
  el.motionSpeed.addEventListener("change", () => {
    saveSettings({ motionSpeed: el.motionSpeed.value });
    applySpeed();
  });
}

function applySpeed() {
  document.documentElement.style.setProperty("--speed", `${speed()}ms`);
}

/** Row spacing across the lists: a class on <html> the CSS keys off, so one
    switch tightens every table and the Watchlist cards at once. */
function applyDensity() {
  document.documentElement.classList.toggle("density-compact", loadSettings().density === "compact");
}

/**
 * Play a one-shot animation, restarting it if it is already on the element.
 *
 * The class comes off again when it finishes, and that is not tidiness. An
 * element left holding a transform animation keeps a transform — an identity
 * matrix rather than `none` — and any transform makes it the containing block
 * for `position: fixed` inside it. Leave it on the section and the expanded
 * panel is fixed to the section instead of the window.
 *
 * `keep` is for the fade a panel leaves on: it has to hold its last frame
 * until the row underneath is rebuilt, and it is on its way out anyway.
 */
function play(node, className, { keep = false } = {}) {
  if (!node || !animates()) return;

  node.classList.remove(className);
  /* Reading layout between the two is what makes the browser start again
     rather than treat it as the same running animation. */
  void node.offsetWidth;
  node.classList.add(className);

  if (!keep) {
    node.addEventListener(
      "animationend",
      () => node.classList.remove(className),
      { once: true }
    );
  }
}

/* ---------- large display ---------- */

const isStaged = (app) => Boolean(stagedApp) && keyOf(stagedApp) === keyOf(app);

/* A sheet on its way out is marked .leaving, so one opened during its exit
   animation is the one these find. */
const stageEl = () => document.querySelector(".stage:not(.leaving)");

/**
 * Take the whole window for one app.
 *
 * The overlay is its own element with its own copy of the panel; the row it
 * came from is left exactly as it was, still holding its own. Nothing empties
 * itself as this opens, so there is nothing to see flicker underneath.
 */
function openStage(app, scope = null) {
  closeStage({ animate: false });

  stagedApp = app;
  stagedScope = scope;
  /* Nothing behind it should scroll while it is covering the page. */
  document.documentElement.classList.add("staged");

  const stage = document.createElement("div");
  stage.className = "stage";
  stage.append(appPanel(app, { staged: true, scope }));
  document.body.append(stage);

  play(stage, "stage-in");
}

/**
 * Put the window back.
 *
 * The overlay lives on <body> and the scroll lock on <html>, so anything that
 * can take it off screen has to come through here — otherwise the page is left
 * locked with nothing visible to unlock it, which is what Back used to do.
 */
function closeStage({ animate = true } = {}) {
  if (!stagedApp) return;

  /* The pictures are the panel's own second sheet, so they leave with it. */
  closeGallery({ animate });

  stagedApp = null;
  stagedScope = null;
  const stage = stageEl();

  stage?.classList.add("leaving");
  const done = () => {
    stage?.remove();
    releaseScrollLock();
  };

  if (!stage || !animate || !animates()) return done();

  play(stage, "stage-out", { keep: true });
  setTimeout(done, speed());
}

/** Rebuild what the overlay is showing — after a check, say. */
function refreshStage() {
  const stage = stageEl();
  if (!stagedApp || !stage) return;

  /* Keep the reader where they were in a list that may be hundreds long. */
  const at = stage.scrollTop;
  const inner = saveScrolls(stage);
  stage.replaceChildren(appPanel(stagedApp, { staged: true, scope: stagedScope }));
  restoreScrolls(stage, inner);
  stage.scrollTop = at;
}

/* ---------- the app's pictures ---------- */

const galleryEl = () => document.querySelector(".gallery:not(.leaving)");

/* The page stays held still while any sheet is still up — one closing must not
   unlock the page under one opened during its exit animation. */
function releaseScrollLock() {
  if (!stagedApp && !stageEl() && !galleryEl()) document.documentElement.classList.remove("staged");
}

/**
 * One picture, drawn the same in the sheet over a panel and in the art tab.
 *
 * Never bigger than the store rendered it: a 64px launcher icon stretched
 * across the column is a worse picture than a 64px icon. The tile art carries
 * no size in its URL and is not all one size, so it is simply left at whatever
 * the file turns out to be.
 */
function shotFigure(shot) {
  const cap = shot.natural
    ? ` style="width:auto"`
    : shot.width
      ? ` style="max-width:${shot.width}px"`
      : "";

  return `<figure class="shot">
    ${
      shot.kind === "video"
        ? `<video controls preload="none" playsinline${cap}
             src="${esc(shot.uri)}"
             ${shot.poster ? `poster="${esc(shot.poster)}"` : ""}></video>`
        : `<a href="${esc(shot.uri)}" target="_blank" rel="noopener">
             <img src="${esc(shot.uri)}" alt="${esc(shot.label)}"
                  loading="lazy"${cap}>
           </a>`
    }
    <figcaption>${esc(shot.label)}</figcaption>
  </figure>`;
}

/**
 * Meta's CDN drops the odd request when a dozen arrive at once. A picture that
 * does not arrive says so in its own frame, rather than leaving the browser's
 * broken-image icon standing in the grid.
 *
 * On the container and captured, since `error` from an image does not bubble.
 */
function watchShots(node) {
  node.addEventListener(
    "error",
    (e) => {
      const img = e.target.closest?.(".shot img");
      if (!img) return;

      const gone = document.createElement("div");
      gone.className = "shot-gone";
      gone.textContent = "didn’t load";
      img.replaceWith(gone);
    },
    true
  );
}

/**
 * A second sheet over the first: every picture the store page holds for one app.
 *
 * It covers the expanded panel rather than replacing it, so closing this one
 * puts the reader back where they were — the app they were already reading,
 * scrolled where they left it.
 */
function openGallery(app, shots, heading = `${app.name} — images`) {
  closeGallery({ animate: false });

  const gallery = document.createElement("div");
  gallery.className = "gallery";
  gallery.innerHTML = `
    <button type="button" class="stage-btn" data-close>Close</button>
    <h3 class="stage-title">${esc(heading)}</h3>
    <div class="shots">${shots.map(shotFigure).join("")}</div>`;

  gallery
    .querySelector("[data-close]")
    .addEventListener("click", () => closeGallery());

  watchShots(gallery);

  /* Opened over a panel the lock is already on; opened from a tab — the whole
     table at once — it has to take it itself, or the list scrolls underneath. */
  document.documentElement.classList.add("staged");

  document.body.append(gallery);
  play(gallery, "stage-in");
}

/** Take the pictures away again. The panel underneath was never touched. */
function closeGallery({ animate = true } = {}) {
  const gallery = galleryEl();
  if (!gallery) return;

  gallery.classList.add("leaving");
  const done = () => {
    gallery.remove();
    /* The panel underneath, if there is one, still wants the page held still —
       it takes the lock off itself when it goes. */
    releaseScrollLock();
  };

  if (!animate || !animates()) return done();

  play(gallery, "stage-out", { keep: true });
  setTimeout(done, speed());
}

/**
 * Show everything the store page has for this app.
 *
 * The artwork arrives with the offer, so a checked app already has it and this
 * opens straight away; anything else fetches the same page query once and keeps
 * it. Nothing is fetched from Meta's CDN with app art turned off, which is why
 * the button is only there when it is on.
 */
async function showImages(app, button, out) {
  /* Three places art comes from, shown as one set with anything they have in
     common kept once:

       the store page — the big pictures, so they lead;
       the list the app arrived in — the library and the default-apps query both
         send their own icons and covers, which the page does not carry;
       this repo — the layered tile art a headset composes its shelf from, which
         the store does not publish at all.  */
  const show = (page, tiles) => {
    const shots = mergeMedia(page, app.media, tiles);
    if (shots.length) openGallery(app, shots);
    else out.innerHTML = `<p>The store has no artwork for this app.</p>`;
  };

  button.disabled = true;
  button.textContent = "Loading images…";
  out.innerHTML = "";

  /* Off the same table for every app, so this is one fetch a session. */
  const tiles = await spatialIcons(app.packageName).catch(() => []);

  if (media.has(app.id)) {
    show(media.get(app.id), tiles);
  } else {
    try {
      const page = await appPage(app.id, el.hmd.value);
      media.set(app.id, page.media);
      show(page.media, tiles);
    } catch (err) {
      /* An app that came with artwork of its own still has pictures to show, so
         a store page that refuses — an unpublished app, a Rift title, a token
         that may not read it — is a note beside them rather than instead. */
      out.innerHTML = `<p class="warn">No store page: ${esc(err.message)}</p>`;
      if (app.media?.length || tiles.length) show([], tiles);
    }
  }

  button.disabled = false;
  button.textContent = "Show more images";
}

/**
 * Give one app's panel the whole browser window, or give it back.
 *
 * The row is rebuilt rather than reshuffled: the panel is laid out from the
 * same markup either way, so the only thing that changes is which arrangement
 * it is built into — and a check that redraws the row mid-view keeps it.
 */
function toggleStage(app, scope = null) {
  if (isStaged(app)) closeStage();
  else openStage(app, scope);
}

function initStage() {
  /* This browser's scrollbar width. The page keeps its gutter reserved even
     while the sheet is up — that is what stops everything shifting — so the
     sheet is told to hang out over the gutter by exactly this much. Measured
     off a box of its own: reading it from the document at startup returns 0,
     because nothing has been laid out yet. */
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:absolute;top:-9999px;width:100px;height:100px;overflow:scroll";
  document.body.append(probe);
  document.documentElement.style.setProperty(
    "--sbw",
    `${probe.offsetWidth - probe.clientWidth}px`
  );
  probe.remove();


  /* One sheet at a time, topmost first: Escape over the pictures puts the
     reader back on the panel they opened them from, not on the list. */
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (galleryEl()) closeGallery();
    else closeStage();
  });
}

/* ---------- views ---------- */

/* The nav menus. Click to open, click anywhere else — or Escape, or picking a
   screen — to close. Only one is open at a time, so opening one shuts the other. */
function initNav() {
  const close = (g) => {
    g.querySelector(".navmenu").hidden = true;
    g.querySelector(".navtop").setAttribute("aria-expanded", "false");
  };
  const closeAll = () => {
    for (const g of el.navGroups) close(g);
  };

  for (const g of el.navGroups) {
    const top = g.querySelector(".navtop");
    const menu = g.querySelector(".navmenu");

    top.addEventListener("click", () => {
      const open = menu.hidden;
      closeAll();
      if (open) {
        menu.hidden = false;
        top.setAttribute("aria-expanded", "true");
      }
    });

    /* The link changes the hash, applyView takes it from there. */
    menu.addEventListener("click", (e) => {
      if (e.target.closest("a")) closeAll();
    });
  }

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".navgroup")) closeAll();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAll();
  });
}

function initViews() {
  /* Back and Forward: the screen, then what it was showing. */
  window.addEventListener("popstate", () => {
    applyView();
    restoreRoute();
  });
  /* Links to a screen (href="/settings", or an old "#settings") move without a reload.
     A new tab, a download, or a modified click is left to the browser. */
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest("a[href]");
    if (!a || a.target || a.hasAttribute("download")) return;
    const href = a.getAttribute("href");
    const screen = href.match(/^[#/]([a-z]+)$/)?.[1];
    if (screen && VIEWS.includes(screen)) {
      e.preventDefault();
      go(`/${screen}`);
    } else if (href.length > 1 && href.startsWith("#")) {
      /* A place on this page: with <base href="/"> the browser would leave for the home page. */
      const target = document.getElementById(href.slice(1));
      if (target) {
        e.preventDefault();
        target.scrollIntoView();
      }
    }
  });
  /* The reader's chosen landing screen: when the site opens on the bare home
     page (no deep link) — and not inside the headset app, where "/" is the
     Downgrade home — send them to it before the first paint. A screen turned off
     in the setup guide is handled by applyView, which redirects to the first
     enabled one. */
  const def = loadSettings().defaultView;
  if (!IN_APP && routeParts().length === 0 && def && def !== "apps" && VIEWS.includes(def) && !WIP_VIEWS.includes(def)) {
    history.replaceState(null, "", "/" + def);
  }
  applyView();
}

/** Move to another screen, as a step Back can undo. */
function go(path) {
  if (path !== location.pathname) history.pushState(null, "", path);
  applyView();
}

/* ---------- links ----------
   The address is a link to what is on screen, and can be copied as it stands:
     /search/beat%20saber               a search on Apps and games
     /apps/2448060205267927/builds      one app, open on its Builds tab
     /worlds/<id>   a looked-up world      /orgs/<id>   an organization's apps
     /settings, /mine, …                every other screen
   It is rewritten in place as the screen changes (replaceState, so Back steps
   between screens, not through every search) and read on arrival — a shared link,
   or a reload — to run the same steps again. The account-only screens link to the
   screen itself; what they list belongs to whoever is signed in.

   The host (Cloudflare Pages) answers any path that is not a file with index.html,
   so /apps/… arrives here as it stands. <base href="/"> keeps every relative file
   (css/, js/, downloads/) loading from the root, whatever the path. */

/** The path, in parts: /apps/123/builds -> ["apps", "123", "builds"]. */
function routeParts() {
  const parts = location.pathname.split("/").filter(Boolean).map((p) => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  if (parts[0] === "index.html") parts.shift();
  return parts;
}

/** Whether the path is one MetaDB has a screen for: a known screen, with only the
    parts it takes — an app id and panel tab, a search, a world or an organization. */
function routeKnown() {
  const [view = "", a = null, b = null, ...more] = routeParts();
  if (more.length) return false;
  if (view === "") return true;
  if (WIP_VIEWS.includes(view)) return false;
  if (view === "search") return b === null;
  if (view === "apps") return (a === null || /^\d{5,}$/.test(a)) && (b === null || PANEL_TABS.includes(b));
  if (view === "worlds" || view === "orgs") return b === null;
  return VIEWS.includes(view) && a === null;
}

/** What the path describes. */
function routeState() {
  const [view = "", a = null, b = null] = routeParts();
  if (view === "search") return { view: "apps", q: a };
  if (view === "apps" || view === "") {
    return { view: "apps", app: /^\d{5,}$/.test(a ?? "") ? a : null, tab: PANEL_TABS.includes(b) ? b : null };
  }
  if (view === "worlds") return { view, world: a };
  if (view === "orgs") return { view, org: a };
  return { view };
}

/** The path for a state: an open app wins over the search it came from. */
function pathFor(s) {
  const e = encodeURIComponent;
  if (s.view === "apps") {
    if (/^\d{5,}$/.test(s.app ?? "")) {
      return `/apps/${e(s.app)}${PANEL_TABS.includes(s.tab) && s.tab !== "store" ? `/${e(s.tab)}` : ""}`;
    }
    return s.q ? `/search/${e(s.q)}` : "/apps";
  }
  if (s.view === "worlds" && s.world) return `/worlds/${e(s.world)}`;
  if (s.view === "orgs" && s.org) return `/orgs/${e(s.org)}`;
  return `/${s.view}`;
}

/** Change part of what the address says; null or "" drops it. */
function setRoute(changes) {
  if ("q" in changes) routeSearch = changes.q ?? "";
  const s = { ...routeState(), ...changes };
  if (s.view === "apps" && !s.app && !s.q) s.q = routeSearch;
  const next = pathFor(s);
  /* Nothing to say on the home page (the empty search run at start-up): "/" stays
     "/" — in the headset app "/" means Downgrade, and "/apps" the full site. */
  if (next === "/apps" && !routeParts().length) return;
  if (next !== location.pathname) history.replaceState(history.state, "", next + location.search);
}

/** Put back what the address describes. */
async function restoreRoute() {
  const s = routeState();

  if (s.view === "apps") {
    const q = (s.q ?? "").trim() || s.app;
    if (!q) return;
    if (s.q) routeSearch = s.q;
    /* Already showing (Back to the same search) — no need to ask again. */
    if (el.q.value.trim() !== q || !listing.length) {
      restoringRoute = true;
      el.q.value = q;
      try {
        await runSearch();
      } finally {
        restoringRoute = false;
      }
    }
    const hit = s.app && listing.find((a) => String(a.id) === s.app);
    if (!hit) return;
    if (s.tab) layoutState.panelTabs.set(openKey("main", hit), s.tab);
    open.add(openKey("main", hit));
    renderAll();
    /* Scrolled to just below the top bar, which stays over the page. */
    const row = el.rows.querySelector(`tr[data-id="${CSS.escape(String(keyOf(hit)))}"]`);
    if (row) {
      const bar = document.querySelector(".topbar")?.getBoundingClientRect().height ?? 0;
      window.scrollTo({ top: row.getBoundingClientRect().top + scrollY - bar - 12 });
    }
  } else if (s.view === "worlds" && s.world) {
    el.worldLookup.value = s.world;
    lookUpWorld();
  } else if (s.view === "orgs" && /^\d+$/.test(s.org ?? "")) {
    el.orgId.value = s.org;
    runOrgApps();
  }
}

/* The first screen still switched on, in menu order, for when a disabled one is
   asked for. Settings is the last resort and is never switchable. */
function firstEnabledSection(off) {
  const order = ["apps", "store", "plus", "default", "worlds", "orgs", "explore", "watchlist", "devices", "updater", "mine", "purchases", "credit", "wishlist", "people", "photos", "avatar", "adb", "companion"];
  return order.find((v) => !off.includes(v)) ?? "settings";
}

/* Hide the nav links (and any menu left with nothing in it) for screens turned
   off in the setup guide. Settings and Get the app are never hidden. */
/* A nav link's name without its count badge — the Watchlist link carries one, and
   reading its whole text gives "Watchlist3". */
function navLabel(a) {
  const copy = a.cloneNode(true);
  for (const badge of copy.querySelectorAll(".navbadge")) badge.remove();
  return copy.textContent.replace(/\s+/g, " ").trim();
}

/** The screens a nav link stands for: its own, or each tab of its group. */
function navViews(a) {
  return (a.dataset.views || a.dataset.view).split(" ");
}

/** Every switchable screen as [view, label], in menu order — a grouped entry
    gives one per tab ("Library — Purchases"). The setup guide and the landing
    picker list these. */
function screenList() {
  const out = [];
  for (const a of el.navLinks) {
    const v = a.dataset.view;
    if (v === "settings" || v === "getapp") continue;
    const group = a.dataset.views && SCREEN_GROUPS.find((g) => g.views.some(([x]) => x === v));
    if (group) out.push(...group.views.map(([x, label]) => [x, `${group.name} — ${label}`]));
    else out.push([v, navLabel(a)]);
  }
  return out;
}

/* The tab strip under a grouped screen's heading: links, one per tab still
   switched on, the current one marked. Made the first time, then kept in step. */
function syncScreenTabs(off) {
  for (const g of SCREEN_GROUPS) {
    const on = g.views.filter(([v]) => !off.has(v));
    for (const [v] of g.views) {
      const section = document.getElementById(`view-${v}`);
      if (!section) continue;
      let strip = section.querySelector(":scope > .screen-tabs");
      if (!strip) {
        strip = document.createElement("nav");
        strip.className = "companion-tabs panel-tabs screen-tabs";
        strip.setAttribute("aria-label", g.name);
        section.querySelector(":scope > h2")?.after(strip);
      }
      strip.innerHTML = on
        .map(
          ([x, label]) =>
            `<a class="companion-tab${x === v ? " on" : ""}" href="/${x}"${x === v ? ` aria-current="page"` : ""}>${esc(label)}</a>`
        )
        .join("");
      /* One tab left is no choice: the heading stands alone. */
      strip.hidden = on.length < 2;
    }
  }
}

function applyFeatureVisibility() {
  const off = new Set(loadSettings().sectionsOff);
  for (const a of el.navLinks) {
    const v = a.dataset.view;
    if (v === "settings" || v === "getapp") continue;
    const first = navViews(a).find((x) => !off.has(x));
    a.hidden = !first;
    if (a.dataset.views && first) a.setAttribute("href", `/${first}`);
  }
  syncScreenTabs(off);
  for (const g of el.navGroups) {
    const links = [...g.querySelectorAll("a[data-view]")];
    g.hidden = links.length > 0 && links.every((a) => a.hidden);
  }
}

function applyView() {
  /* Back, Forward or a tab in the nav — the panel belongs to the screen it was
     opened from, and its row is about to be hidden along with that screen.
     Nothing to fade out to, since that screen is going with it. */
  closeStage({ animate: false });

  const hash = routeView();

  /* Inside the headset app the Downgrade layout is home: it takes the whole
     window until Full site is pressed, and the choice is remembered. A site
     screen named in the address means the site layout. */
  if (IN_APP) {
    const dg = hash === "downgrade" || (!hash && loadSettings().layout !== "site");
    document.documentElement.classList.toggle("layout-dg", dg);
    const want = dg ? "downgrade" : "site";
    if (loadSettings().layout !== want) saveSettings({ layout: want });
    if (dg) {
      /* After setup finishes: the first applyView() runs while the rest of
         this module is still being defined, and loading the list renders it. */
      setTimeout(openDowngrade, 0);
      return;
    }
  }

  const views = ["home", "mine", "purchases", "credit", "wishlist", "people", "photos", "explore", "watchlist", "avatar", "devices", "updater", "worlds", "orgs", "default", "plus", "store", "adb", "companion", "settings", "getapp"];
  let view = views.includes(hash) && !(IN_APP && (hash === "adb" || hash === "companion")) ? hash : "apps";
  /* An address that names no screen (or a screen with parts it does not take) is
     the 404 screen, not a silent Apps and games. */
  if (!routeKnown()) view = "notfound";

  /* A screen switched off in the setup guide is not shown. Settings and Get the
     app are never switchable, so this always lands somewhere. */
  const sectionsOff = loadSettings().sectionsOff;
  if (view !== "settings" && view !== "getapp" && view !== "notfound" && sectionsOff.includes(view)) {
    view = firstEnabledSection(sectionsOff);
  }

  el.viewApps.hidden = view !== "apps";
  el.viewMine.hidden = view !== "mine";
  el.viewPurchases.hidden = view !== "purchases";
  el.viewCredit.hidden = view !== "credit";
  el.viewWishlist.hidden = view !== "wishlist";
  el.viewPeople.hidden = view !== "people";
  if (view === "people") renderPeople();
  el.viewExplore.hidden = view !== "explore";
  el.viewPhotos.hidden = view !== "photos";
  if (view === "photos") renderPhotos();
  if (view === "explore") renderExplore();
  el.viewWatchlist.hidden = view !== "watchlist";
  el.viewAvatar.hidden = view !== "avatar";
  el.viewDevices.hidden = view !== "devices";
  el.viewUpdater.hidden = view !== "updater";
  el.viewNotfound.hidden = view !== "notfound";
  if (view === "notfound") el.notfoundPath.textContent = `/${routeParts().join("/")}`;
  el.viewHome.hidden = view !== "home";
  if (view === "home") renderHome();
  /* Next tick: the first applyView runs during module setup, before the Updater's
     constants further down exist. */
  if (view === "updater") setTimeout(renderUpdater, 0);
  el.viewWorlds.hidden = view !== "worlds";
  el.viewOrgs.hidden = view !== "orgs";
  el.viewDefault.hidden = view !== "default";
  el.viewPlus.hidden = view !== "plus";
  el.viewStore.hidden = view !== "store";
  el.viewHeadset.hidden = view !== "adb";
  el.viewCompanion.hidden = view !== "companion";
  el.viewSettings.hidden = view !== "settings";
  el.viewGetapp.hidden = view !== "getapp";
  if (view === "getapp") showAppInfo();
  if (view === "watchlist") renderWatch();

  if (view === "companion") {
    import("./companion.js?v=272")
      .then((m) => m.initCompanion(el.viewCompanion))
      .catch((e) => {
        /* An engine that cannot even read companion.js (the Quest 1's) has no
           Web Bluetooth either: say so rather than leaving a dead Connect button. */
        console.error("companion init failed", e);
        if (!navigator.bluetooth) el.viewCompanion.querySelector("#companionUnsupported")?.removeAttribute("hidden");
      });
  }

  /* the limit only governs the apps list, so hide it elsewhere */
  el.limitbar.hidden = view !== "apps";

  if ([...staleTables].some((t) => !onHiddenScreen(t))) renderAll();

  applyFeatureVisibility();
  for (const a of el.navLinks) a.classList.toggle("on", navViews(a).includes(view));
  /* A menu is marked as the current one when the screen on show is one of its own. */
  for (const g of el.navGroups) {
    g.querySelector(".navtop").classList.toggle("on", !!g.querySelector("a.on"));
  }
  window.scrollTo(0, 0);
  /* On a phone a grouped screen's tabs scroll sideways: bring the open one into
     view rather than leave it past the edge. */
  const tabStrip = document.getElementById(`view-${view}`)?.querySelector(":scope > .screen-tabs");
  const openTab = tabStrip?.querySelector(".on");
  if (openTab && tabStrip.scrollWidth > tabStrip.clientWidth) {
    tabStrip.scrollLeft = 0;
    const over = openTab.getBoundingClientRect().right - tabStrip.getBoundingClientRect().right + 48;
    if (over > 0) tabStrip.scrollLeft = over;
  }

  /* The screen that just arrived, not the one that left: a leaving screen
     would have to be kept on the page to be animated, and it is the arriving
     one the reader is looking for. */
  play(
    [el.viewHome, el.viewApps, el.viewMine, el.viewPurchases, el.viewCredit, el.viewWishlist, el.viewPeople, el.viewPhotos, el.viewExplore, el.viewWatchlist, el.viewAvatar, el.viewDevices, el.viewUpdater, el.viewNotfound, el.viewWorlds, el.viewOrgs, el.viewDefault, el.viewPlus, el.viewStore, el.viewHeadset, el.viewCompanion, el.viewSettings].find(
      (s) => !s.hidden
    ),
    "view-in"
  );

  /* The tour points at the Apps and games screen, so it waits for it — and
     leaving that screen mid-tour ends it. */
  if (view === "apps") maybeTour();
  else endTour();
}

/* ---------- organizations ---------- */

/* Apps published by the organization last looked up. They are ordinary store
   apps, so they render and expand through the same list code as every tab. */
let orgList = [];
/* Organizations already loaded this visit: id -> { list, at }. A lookup within
   ORG_CACHE_MS is drawn from here at once instead of asked again. */
const orgCache = new Map();
const ORG_CACHE_MS = 10 * 60 * 1000;
/* How many org rows are on screen in arrival order while a lookup streams in (so
   each page only appends its new rows), or -1 when the table must be fully redrawn. */
let orgDrawn = -1;
/* Set when the streamed rows already stand in their final order, so the redraw at
   the end of a lookup can be skipped — no flash, no images built twice. */
let orgSkipRebuildOnce = false;
let orgRenderTimer = 0;
/* Org rows waiting to be drawn, in order, put in a hundred per animation frame
   (pumpOrgRows) so a long organization never locks the page while it is drawn.
   orgGen is bumped by every full redraw; a pump from an older one stops on its own.
   orgAfterDrain runs once the queue is empty (the end-of-lookup tidy-up). */
let orgQueue = [];
let orgGen = 0;
let orgPumping = false;
let orgAfterDrain = null;
let orgLoading = false;
let orgAsked = false;
let orgNote = "";

/* The list is fetched whole, then narrowed by platform and the filter box, and
   sorted — all on what is already loaded. "" platform means every platform;
   Oculus Go apps report either "ANDROID" or "ANDROID_3DOF". */
function orgVisible() {
  const p = el.orgPlatform.value;
  const q = el.orgQ.value.trim().toLowerCase();

  let list = orgList;
  if (p === "ANDROID") {
    list = list.filter((a) => a.platform === "ANDROID" || a.platform === "ANDROID_3DOF");
  } else if (p) {
    list = list.filter((a) => a.platform === p);
  }
  list = list.filter((a) => matches(a, q));

  return sorted(list, el.orgSort.value);
}

async function runOrgApps() {
  const id = el.orgId.value.trim();
  if (!/^\d+$/.test(id)) {
    orgList = [];
    orgAsked = true;
    orgNote = "Enter a numeric organization ID.";
    renderAll();
    return;
  }
  if (orgLoading) return;

  /* Looked up already this visit: drawn at once, no request. */
  const hit = orgCache.get(id);
  if (hit && Date.now() - hit.at < ORG_CACHE_MS) {
    orgAsked = true;
    orgNote = "";
    orgList = hit.list;
    setRoute({ org: id });
    renderAll();
    return;
  }

  orgAsked = true;
  orgLoading = true;
  orgNote = "";
  /* A new organization starts empty, so the last one's apps are not counted or
     shown as this one's first page. */
  orgList = [];
  el.orgGo.disabled = true;
  el.orgGo.textContent = "Loading…";
  renderAll();

  /* Each page is drawn as it lands. With no filter and the default A–Z order (the
     order the store sends), the new rows are appended and the rows already on screen
     — and their images — are left alone, so nothing flickers or jumps. With a filter
     or another sort, the table is redrawn instead, at most four times a second. */
  const appendable = () =>
    orgDrawn >= 0 &&
    !el.orgQ.value.trim() &&
    !el.orgPlatform.value &&
    el.orgSort.value === "az" &&
    !onHiddenScreen(el.orgRows);

  try {
    orgList = await orgApps(id, {
      onPage: (list, more) => {
        orgList = list;
        if (more) el.orgGo.textContent = `Loading… ${list.length}`;
        if (appendable() && orgDrawn <= list.length) {
          /* Into the queue, drawn a hundred a frame behind any rows still going in. */
          orgQueue.push(...list.slice(orgDrawn));
          orgDrawn = list.length;
          el.orgEmpty.hidden = list.length > 0;
          if (more) el.orgCount.textContent = `${list.length} apps so far — asking for more…`;
          pumpOrgRows();
        } else if (!orgRenderTimer) {
          orgRenderTimer = setTimeout(() => {
            orgRenderTimer = 0;
            renderOrgSection();
          }, 250);
        }
      },
    });
    orgCache.set(id, { list: orgList, at: Date.now() });
    setRoute({ org: id });
  } catch (err) {
    orgList = [];
    orgNote = err.message || "Could not load the organization's apps.";
  } finally {
    clearTimeout(orgRenderTimer);
    orgRenderTimer = 0;
    orgLoading = false;
    el.orgGo.disabled = false;
    el.orgGo.textContent = "List apps";
    /* Once every streamed row is in: if they already stand in the sorted order, the
       final redraw is skipped — the table is right as it is. */
    const finish = () => {
      const want = orgVisible().map(keyOf).join("\n");
      const have = [...el.orgRows.querySelectorAll(":scope > tr")].map((tr) => tr.dataset.id).join("\n");
      orgSkipRebuildOnce = orgDrawn >= 0 && want === have;
      renderAll();
    };
    if (orgPumping || orgQueue.length) orgAfterDrain = finish;
    else finish();
  }
}

/* ---------- people ----------
   The headset's People-tab lists (check.js): who you follow and who follows you,
   follow requests, recently met, your lobby, and your chats. Each list is fetched
   on Get people only, and kept for the visit, so switching back shows it again. */
function initPeople() {
  el.peopleGo?.addEventListener("click", loadPeople);
  el.peopleQ?.addEventListener("input", renderPeople);
  el.peopleShow?.addEventListener("change", renderPeople);
  el.peopleKind?.addEventListener("change", renderPeople);
  /* A person row opens to their profile; Get profile asks for it. */
  el.peopleRows?.addEventListener("click", (e) => {
    const get = e.target.closest("button[data-person-load]");
    if (get) return loadPerson(get.dataset.personLoad);
    if (e.target.closest("tr.detail")) return;
    const row = e.target.closest("tr[data-person]");
    if (row) togglePerson(row.dataset.person);
  });
  el.peopleRows?.addEventListener("keydown", (e) => {
    const row = e.target.closest?.("tr[data-person]");
    if (row && e.target === row && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      togglePerson(row.dataset.person);
    }
  });
}

function togglePerson(id) {
  if (peopleOpen.has(id)) peopleOpen.delete(id);
  else peopleOpen.add(id);
  renderPeople();
  el.peopleRows.querySelector(`tr[data-person="${CSS.escape(id)}"]`)?.focus();
}

async function loadPerson(id) {
  if (personInfo.get(id)?.loading) return;
  personInfo.set(id, { loading: true });
  renderPeople();
  try {
    personInfo.set(id, { data: await personDetails(id) });
  } catch (err) {
    personInfo.set(id, { note: err.message || "Could not load this profile." });
  }
  renderPeople();
}

/** The open row under a person: their mini profile, once Get profile is pressed. */
function personDetail(p) {
  const info = personInfo.get(p.id);
  let body;
  if (!info) body = `<button type="button" data-person-load="${esc(p.id)}">Get profile</button>`;
  else if (info.loading) body = `<button type="button" disabled>Loading…</button>`;
  else if (info.note) body = `<p class="warn">${esc(info.note)}</p>`;
  else {
    const d = info.data;
    const yn = (v) => (v == null ? null : v ? "Yes" : "No");
    body = `${factGroups([
      [
        "Profile",
        [
          ["Account ID", p.id],
          ["Username", d.alias ? `@${d.alias}` : null],
          ["Followers", d.followers == null ? null : bigNumber(d.followers)],
          ["Following", d.following == null ? null : bigNumber(d.following)],
          ["Instagram", d.instagram?.length ? d.instagram.map((x) => `@${x}`).join(", ") : null],
          ["Profile", d.privateProfile == null ? null : d.privateProfile ? "Private" : "Public"],
          ["Facebook name", d.facebookName],
          ["Doing now", d.presence],
          ["Can call in VR", d.canCall ? words(d.canCall) : null],
          ["Joinable now", yn(d.joinable)],
          ["Unread messages", yn(d.unread)],
        ],
      ],
    ])}${d.bio ? `<h3>Bio</h3><p>${esc(d.bio).replace(/\n/g, "<br>")}</p>` : ""}`;
  }
  return `<tr class="detail"><td colspan="4"><div class="panel">${body}</div></td></tr>`;
}

async function loadPeople() {
  if (peopleState.loading) return;
  const kind = el.peopleKind?.value || "follows";
  peopleState.loading = true;
  el.peopleGo.disabled = el.peopleKind.disabled = true;
  el.peopleGo.textContent = "Loading…";
  renderPeople();
  /* The counts ride along with the first list asked for, once. */
  const [list, counts] = await Promise.allSettled([
    PEOPLE_KINDS[kind].load(),
    peopleState.counts ? Promise.resolve(peopleState.counts) : peopleCounts(),
  ]);
  peopleState.lists[kind] =
    list.status === "fulfilled"
      ? { rows: list.value.people ?? list.value.chats ?? [], more: Boolean(list.value.more), note: "" }
      : { rows: [], more: false, note: list.reason?.message || `Could not load ${PEOPLE_KINDS[kind].what}.` };
  if (counts.status === "fulfilled") peopleState.counts = counts.value;
  peopleState.loading = false;
  el.peopleGo.disabled = el.peopleKind.disabled = false;
  el.peopleGo.textContent = "Get people";
  renderPeople();
}

function renderPeople() {
  if (!el.peopleRows) return;
  const kind = el.peopleKind?.value || "follows";
  const isChats = kind === "chats";
  /* How each person and you relate. The store's values, put in words; one it adds
     later reads as itself rather than going blank. FOLLOWS_EACH_OTHER,
     VIEWER_FOLLOWS_PROFILE, PROFILE_REQUESTED_FOLLOW and NO_FOLLOW are what the store
     sends; PROFILE_FOLLOWS_VIEWER is the remaining case, for when it lists one. */
  const relation = (f) =>
    f === "FOLLOWS_EACH_OTHER"
      ? "mutual"
      : f === "PROFILE_REQUESTED_FOLLOW"
        ? "requested"
        : f === "PROFILE_FOLLOWS_VIEWER" || /FOLLOWED_BY|FOLLOWER$/.test(f || "")
          ? "followers"
          : f === "VIEWER_FOLLOWS_PROFILE" || /FOLLOWING|FOLLOWS$/.test(f || "")
            ? "following"
            : f === "NO_FOLLOW"
              ? "none"
              : "";
  const relationText = (f) =>
    ({
      mutual: "Each other",
      followers: "Follows you",
      following: kind === "follows" ? "Doesn't follow you back" : "You follow them",
      requested: "Wants to follow you",
      none: "Neither follows",
    })[relation(f)] ||
    (f ? String(f).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : "—");

  el.peopleHead.innerHTML = (isChats ? ["Chat", "Status", "Last message", "Kind"] : ["Person", "Status", "Follow", "Can message"])
    .map((h) => `<th scope="col">${h}</th>`)
    .join("");
  /* The follow filters mean nothing for a chat; there "online" is "someone's in it". */
  for (const o of el.peopleShow.options) o.hidden = isChats && (o.value === "mutual" || o.value === "following");
  if (isChats && ["mutual", "following"].includes(el.peopleShow.value)) el.peopleShow.value = "all";

  const state = peopleState.lists[kind];
  const all = state?.rows ?? [];
  const q = el.peopleQ.value.trim().toLowerCase();
  const show = el.peopleShow.value;
  const named = (p) => p.name.toLowerCase().includes(q) || (p.alias || "").toLowerCase().includes(q);
  const live = (p) => (isChats ? p.active || p.members.some((m) => m.online) : p.online);
  const shown = all
    .filter((p) => !q || named(p) || (p.members ?? []).some(named))
    .filter((p) => {
      if (show === "online") return live(p);
      if (isChats) return true;
      const r = relation(p.follow);
      if (show === "mutual") return r === "mutual";
      if (show === "following") return r === "following";
      return true;
    });
  /* Recently met keeps the store's order (latest first), suggestions its ranking,
     and chats theirs (latest message first); the other lists put who is online
     first, then by name. */
  if (kind !== "met" && kind !== "suggested" && !isChats)
    shown.sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));

  const showArt = loadSettings().images;
  const pic = (photo) =>
    showArt && photo
      ? `<img class="art" src="${esc(photo)}" alt="" loading="lazy">`
      : showArt
        ? `<span class="art art-fill" aria-hidden="true"></span>`
        : "";
  el.peopleRows.innerHTML = shown
    .map((p) => {
      if (isChats) {
        const on = p.members.filter((m) => m.online).length;
        const now = p.active ? "Someone's in it now" : on ? `${on} online` : "";
        return `<tr>
          <td class="name">${pic(p.photo)}<strong>${esc(p.name)}</strong>${
            p.oneToOne ? "" : ` <span class="ppl-alias">${p.members.length ? `${p.members.length + 1} people` : "just you"}</span>`
          }</td>
          <td>${p.unread ? `<span class="ppl-on">Unread</span>` : `<span class="ppl-off">Read</span>`}${
            now ? `<div class="ppl-pres">${esc(now)}</div>` : ""
          }</td>
          <td>${p.snippet ? esc(p.snippet) : "—"}</td>
          <td>${p.oneToOne ? "One to one" : "Group"}</td>
        </tr>`;
      }
      /* The store's own line for what they are doing — unless it only says "online",
         which the status already does — and, for recently met, where and when. */
      const met = [p.met, p.metAt ? `Last met ${agoText(p.metAt)}` : null].filter(Boolean).join(" · ");
      const lines = [p.presence && !/^online( now)?$/i.test(p.presence) ? p.presence : null, met || null, p.context]
        .filter(Boolean)
        .map((t) => `<div class="ppl-pres">${esc(t)}</div>`)
        .join("");
      const open = peopleOpen.has(p.id);
      return `<tr class="app" tabindex="0" data-person="${esc(p.id)}" aria-expanded="${open}">
        <td class="name">${pic(p.photo)}<strong>${esc(p.name)}</strong>${
          p.alias && p.alias !== p.name ? ` <span class="ppl-alias">@${esc(p.alias)}</span>` : ""
        }</td>
        <td>${p.online ? `<span class="ppl-on">Online</span>` : `<span class="ppl-off">Offline</span>`}${lines}</td>
        <td>${esc(relationText(p.follow))}</td>
        <td>${p.canMessage ? "Yes" : "No"}</td>
      </tr>${open ? personDetail(p) : ""}`;
    })
    .join("");

  const c = peopleState.counts;
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const totals =
    c && kind === "follows"
      ? [
          c.followers != null ? plural(c.followers, "follower") : null,
          c.following != null ? `${c.following} following` : null,
          c.requests ? plural(c.requests, "follow request") : null,
          c.recentlyMet ? `${c.recentlyMet} recently met` : null,
        ].filter(Boolean).join(" · ")
      : isChats
        ? plural(all.length, "chat")
        : `${all.length} ${all.length === 1 ? "person" : "people"}`;
  const tally = isChats ? `${all.filter((p) => p.unread).length} unread` : `${all.filter(live).length} online`;
  el.peopleCount.textContent = peopleState.loading
    ? "Asking the store…"
    : !state || state.note || (!all.length && kind !== "follows")
      ? ""
      : `${totals}${state.more && kind !== "follows" ? ", more on the headset" : ""} — ${tally}${
          shown.length !== all.length ? `, showing ${shown.length} of ${all.length}` : ""
        }.`;

  el.peopleEmpty.hidden = shown.length > 0 || peopleState.loading;
  el.peopleEmpty.textContent = state?.note
    ? state.note
    : !state
      ? `Press Get people to list ${PEOPLE_KINDS[kind].what}.`
      : all.length
        ? "Nobody matches."
        : PEOPLE_KINDS[kind].none;
  el.peopleEmpty.classList.toggle("warn", Boolean(state?.note));
}

/* ---------- search everything ----------
   The headset's own search box (globalSearch in check.js): apps, movies, TV series,
   sports events, Xbox cloud games and people. Fetched on Search only. An app opens
   its panel; an Xbox game opens Xbox Cloud Gaming in a new tab. */

function initExplore() {
  el.exploreGo?.addEventListener("click", runExplore);
  el.exploreQ?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      runExplore();
    }
  });
  el.exploreShow?.addEventListener("change", renderExplore);
  const open = (row) => {
    if (row.dataset.app) openAppById(row.dataset.app);
    else if (row.dataset.link) window.open(row.dataset.link, "_blank", "noopener");
  };
  el.exploreRows?.addEventListener("click", (e) => {
    if (e.target.closest("tr.detail")) return;
    const media = e.target.closest("tr[data-media]");
    if (media) return toggleMedia(media.dataset.media);
    const row = e.target.closest("tr[data-app], tr[data-link]");
    if (row) open(row);
  });
  el.exploreRows?.addEventListener("keydown", (e) => {
    const row = e.target.closest?.("tr[data-app], tr[data-link], tr[data-media]");
    if (row && e.target === row && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      if (row.dataset.media) toggleMedia(row.dataset.media);
      else open(row);
    }
  });
}

async function runExplore() {
  /* An empty box is the headset's suggestions. */
  const text = el.exploreQ.value.trim();
  if (exploreState.loading) return;
  Object.assign(exploreState, { query: text, loading: true, note: "" });
  el.exploreGo.disabled = true;
  el.exploreGo.textContent = "Searching…";
  renderExplore();
  try {
    exploreState.result = await globalSearch(text);
  } catch (err) {
    exploreState.result = null;
    exploreState.note = err.message || "The search failed.";
  }
  exploreState.loading = false;
  el.exploreGo.disabled = false;
  el.exploreGo.textContent = "Search";
  renderExplore();
}

function renderExplore() {
  if (!el.exploreRows) return;
  const r = exploreState.result;
  const show = el.exploreShow.value;
  const art = loadSettings().images;
  const when = (sec) =>
    new Date(sec * 1000).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const details = (kind, x) => {
    switch (kind) {
      case "apps":
        return [x.packageName, x.lastOpened ? `opened ${agoText(x.lastOpened)}` : null].filter(Boolean).join(" · ");
      case "movies":
        return [x.year, x.genre, x.runtime ? `${Math.round(x.runtime / 60)} min` : null].filter(Boolean).join(" · ");
      case "series":
        return [x.year, x.genre, x.seasons ? `${x.seasons} season${x.seasons === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ");
      case "sports":
        return [x.live ? "Live now" : x.start ? when(x.start) : null, x.app ? `on ${x.app}` : null].filter(Boolean).join(" · ");
      case "xbox":
        return x.link ? "Play in the browser →" : null;
      case "people":
        return [x.alias ? `@${x.alias}` : null, x.presence].filter(Boolean).join(" · ");
      case "events":
        return x.start ? when(x.start) : null;
      case "websites":
        return x.link ? x.link.replace(/^https?:\/\//, "").replace(/\/$/, "") : null;
    }
    return null;
  };
  const rows = r
    ? EXPLORE_KINDS.filter(([k]) => show === "all" || show === k).flatMap(([k, label]) => r[k].map((x) => ({ k, label, x })))
    : [];
  el.exploreRows.innerHTML = rows
    .map(({ k, label, x }) => {
      const isMedia = k === "movies" || k === "series";
      const act =
        k === "apps"
          ? ` data-app="${esc(x.id)}"`
          : isMedia
            ? ` data-media="${esc(x.id)}" aria-expanded="${mediaOpen.has(x.id)}"`
            : (k === "xbox" || k === "websites") && x.link
              ? ` data-link="${esc(x.link)}"`
              : "";
      const pic = art
        ? x.image
          ? `<img class="art" src="${esc(x.image)}" alt="" loading="lazy">`
          : `<span class="art art-fill" aria-hidden="true"></span>`
        : "";
      return `<tr${act ? ` class="app" tabindex="0"${act}` : ""}>
        <td class="name">${pic}<span class="ex-title">${esc(x.title)}<span class="ex-kind">${esc(label)}</span></span></td>
        <td class="ex-detail">${esc(details(k, x) || "—")}</td>
      </tr>${isMedia && mediaOpen.has(x.id) ? mediaDetailRow(x.id) : ""}`;
    })
    .join("");

  const total = r ? EXPLORE_KINDS.reduce((n, [k]) => n + r[k].length, 0) : 0;
  const parts = r
    ? EXPLORE_KINDS.filter(([k]) => r[k].length).map(([k]) => {
        const n = r[k].length;
        const [one, many] = {
          apps: ["app", "apps"],
          movies: ["movie", "movies"],
          series: ["TV series", "TV series"],
          sports: ["sports event", "sports events"],
          xbox: ["Xbox cloud game", "Xbox cloud games"],
          people: ["person", "people"],
          events: ["event", "events"],
          websites: ["website", "websites"],
        }[k];
        return `${n} ${n === 1 ? one : many}`;
      })
    : [];
  el.exploreCount.textContent = exploreState.loading
    ? "Asking the store…"
    : r && total
      ? `${exploreState.query ? `"${exploreState.query}"` : "Suggested before you type"}: ${parts.join(" · ")}.`
      : "";
  el.exploreEmpty.hidden = rows.length > 0 || exploreState.loading;
  el.exploreEmpty.textContent = exploreState.note
    ? exploreState.note
    : !r
      ? "Type something and press Search — or press Search with the box empty for the headset's suggestions."
      : total
        ? "Nothing of that kind matched."
        : `Nothing matched "${exploreState.query}".`;
  el.exploreEmpty.classList.toggle("warn", Boolean(exploreState.note));
}

/* ---------- photos ----------
   The headset Gallery's own list (headsetPhotos in check.js): thumbnails in a grid,
   each opening its full-size copy. Fetched on Get photos, then a page per Load more. */
function initPhotos() {
  el.photoGo?.addEventListener("click", () => loadPhotos(true));
  el.photoMore?.addEventListener("click", () => loadPhotos(false));
  el.photoShow?.addEventListener("change", renderPhotos);
  el.photoFrom?.addEventListener("change", renderPhotos);
  el.photoTo?.addEventListener("change", renderPhotos);
}

/* Get photos loads every page, drawing each as it lands; the button counts as it
   goes. The date range filters what is loaded, so it is exact and costs nothing.
   Load more stays for a load that stopped part-way (a page that failed). */
async function loadPhotos(fresh) {
  if (photoState.loading) return;
  if (fresh) Object.assign(photoState, { items: [], cursor: null });
  Object.assign(photoState, { loading: true, asked: true, note: "" });
  const button = fresh ? el.photoGo : el.photoMore;
  const label = button.textContent;
  button.disabled = true;
  try {
    for (let guard = 0; guard < 200; guard++) {
      button.textContent = photoState.items.length ? `Loading… ${photoState.items.length}` : "Loading…";
      renderPhotos();
      const page = await headsetPhotos(photoState.cursor);
      const have = new Set(photoState.items.map((x) => x.id));
      photoState.items.push(...page.items.filter((x) => !have.has(x.id)));
      photoState.cursor = page.cursor;
      if (!page.cursor) break;
    }
  } catch (err) {
    photoState.note = err.message || "Could not load your photos.";
  }
  photoState.loading = false;
  button.disabled = false;
  button.textContent = label;
  renderPhotos();
}

function renderPhotos() {
  if (!el.photoGrid) return;
  const show = el.photoShow.value;
  const all = photoState.items;
  /* The date boxes, as seconds: from the start of the first day to the end of the last. */
  const secs = (v, end) => (v ? Math.floor(new Date(`${v}T${end ? "23:59:59" : "00:00:00"}`).getTime() / 1000) : null);
  const from = secs(el.photoFrom.value, false);
  const to = secs(el.photoTo.value, true);
  const shown = all.filter(
    (x) =>
      (show === "photos" ? !x.video : show === "videos" ? x.video : show === "favorites" ? x.favorite : true) &&
      (from == null || (x.taken && x.taken >= from)) &&
      (to == null || (x.taken && x.taken <= to))
  );
  const day = (sec) => new Date(sec * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const len = (ms) => {
    const s = Math.round(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  el.photoGrid.innerHTML = shown
    .map((x) => {
      const where = x.world || x.app || "Headset";
      const label = `${x.video ? "Video" : "Photo"} from ${where}${x.taken ? `, ${day(x.taken)}` : ""}`;
      return `<a class="photo" href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="${esc(label)}">
        <img src="${esc(x.thumb)}" alt="" loading="lazy">
        ${x.video ? `<span class="photo-badge">${x.duration ? esc(len(x.duration)) : "Video"}</span>` : ""}
        <span class="photo-cap"><span class="photo-where">${esc(where)}</span>${
          x.taken ? `<span class="photo-when">${esc(day(x.taken))}${x.favorite ? " · Favourite" : ""}</span>` : ""
        }</span>
      </a>`;
    })
    .join("");
  const videos = all.filter((x) => x.video).length;
  el.photoCount.textContent = photoState.loading && !all.length
    ? "Asking the store…"
    : all.length
      ? `${all.length - videos} photo${all.length - videos === 1 ? "" : "s"} and ${videos} video${videos === 1 ? "" : "s"}${
          photoState.loading ? " so far" : photoState.cursor ? " — stopped part-way; Load more carries on" : ""
        }${shown.length !== all.length ? `, showing ${shown.length}` : ""}.`
      : "";
  el.photoEmpty.hidden = shown.length > 0 || (photoState.loading && !all.length);
  el.photoEmpty.textContent = photoState.note
    ? photoState.note
    : !photoState.asked
      ? "Press Get photos to list what your headsets have uploaded."
      : all.length
        ? photoState.cursor
          ? "Nothing of that kind so far — Load more carries on from where it stopped."
          : "Nothing matches that kind and those dates."
        : "Your headsets haven't uploaded any photos or videos.";
  el.photoEmpty.classList.toggle("warn", Boolean(photoState.note));
  el.photoMoreBar.hidden = !photoState.cursor || photoState.loading;
}

/* ---------- store credit (Library → Store credit) ---------- */
function initCredit() {
  el.creditGo?.addEventListener("click", loadCredit);
}

async function loadCredit() {
  el.creditGo.disabled = true;
  el.creditGo.textContent = "Loading…";
  el.creditCount.textContent = "Asking the store…";
  try {
    const [h, refs] = await Promise.all([storeCreditHistory(), storeReferrals().catch(() => null)]);
    const day = (sec) => new Date(sec * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    el.creditRows.innerHTML = h.entries
      .map(
        (e) => `<tr>
          <td>${esc(e.title || words(e.type || "") || "—")}${e.detail ? `<div class="ppl-pres">${esc(e.detail)}</div>` : ""}</td>
          <td>${e.time ? esc(day(e.time)) : "—"}</td>
          <td class="num">${esc(e.amount || "—")}</td>
        </tr>`
      )
      .join("");
    el.creditCount.textContent = `Balance ${h.balance ?? "unknown"} — ${h.entries.length} entr${h.entries.length === 1 ? "y" : "ies"}${
      h.more ? ", the most recent ones" : ""
    }.${
      refs
        ? ` App referrals: ${refs.accepted} accepted, ${refs.earned ?? "$0"} earned this year${refs.limit ? ` of ${refs.limit}` : ""}.`
        : ""
    }`;
    el.creditTable.hidden = !h.entries.length;
    el.creditEmpty.hidden = Boolean(h.entries.length);
    el.creditEmpty.classList.remove("warn");
    el.creditEmpty.textContent = "Nothing has added to or been paid from your store credit.";
  } catch (err) {
    el.creditRows.innerHTML = "";
    el.creditTable.hidden = true;
    el.creditCount.textContent = "";
    el.creditEmpty.hidden = false;
    el.creditEmpty.classList.add("warn");
    el.creditEmpty.textContent = err.message || "Could not load your credit history.";
  }
  el.creditGo.disabled = false;
  el.creditGo.textContent = "Get credit history";
}

/* A movie or series opens to its page (mediaDetails, fetched when the row opens):
   the art, what it is about, and where to watch it — each provider a link that
   opens the title on that service. */
function toggleMedia(id) {
  if (mediaOpen.has(id)) mediaOpen.delete(id);
  else {
    mediaOpen.add(id);
    if (!mediaInfo.has(id)) loadMedia(id);
  }
  renderExplore();
  el.exploreRows.querySelector(`tr[data-media="${CSS.escape(id)}"]`)?.focus();
}

async function loadMedia(id) {
  mediaInfo.set(id, { loading: true });
  try {
    mediaInfo.set(id, { data: await mediaDetails(id) });
  } catch (err) {
    mediaInfo.set(id, { note: err.message || "Could not load this title." });
  }
  renderExplore();
}

function mediaDetailRow(id) {
  const info = mediaInfo.get(id);
  let body;
  if (!info || info.loading) body = `<p class="muted">Loading…</p>`;
  else if (info.note) body = `<p class="warn">${esc(info.note)}</p>`;
  else {
    const m = info.data;
    const len = m.runtime ? `${Math.floor(m.runtime / 3600) ? `${Math.floor(m.runtime / 3600)} h ` : ""}${Math.round((m.runtime % 3600) / 60)} min` : null;
    const watch = m.watch.length
      ? `<h3>Where to watch</h3><ul class="watch-list">${m.watch
          .map((w) =>
            w.url
              ? `<li><a class="linkbtn" href="${esc(w.url)}" target="_blank" rel="noopener">${esc(w.provider)}</a></li>`
              : `<li>${esc(w.provider)}</li>`
          )
          .join("")}</ul>`
      : `<p class="hint">The store lists nowhere to watch it right now.</p>`;
    body = `<div class="media-detail">${
      loadSettings().images && m.art ? `<img class="media-art" src="${esc(m.art)}" alt="" loading="lazy">` : ""
    }<div class="media-text">${factGroups([
      [
        m.kind === "series" ? "TV series" : "Movie",
        [
          ["Genres", m.genres.join(", ")],
          ["Year", m.year ? String(m.year) : null],
          [m.kind === "series" ? "Seasons" : "Length", m.kind === "series" ? (m.seasons ? String(m.seasons) : null) : len],
          ["Age rating", m.rating],
        ],
      ],
    ])}${m.description ? `<p>${esc(m.description)}</p>` : ""}${watch}</div></div>`;
  }
  return `<tr class="detail"><td colspan="2"><div class="panel">${body}</div></td></tr>`;
}

/* ---------- a revision's details (an app's Revisions table) ----------
   A revision opens to what it was: its review and release state, the build it
   shipped and the store listing it set (submissionDetail), plus what changed
   since the revision before it, which is asked for alongside. Fetched when the
   row is opened, kept for the visit; switchable under Extra lookups. */
function initRevisions() {
  const toggle = (row) => {
    const id = row.dataset.rev;
    if (revOpen.has(id)) {
      revOpen.delete(id);
      row.nextElementSibling?.matches(".rev-detail") && row.nextElementSibling.remove();
    } else {
      revOpen.add(id);
      /* A failed read is asked again on the next open (after signing in, say). */
      if (!revInfo.has(id) || revInfo.get(id).note) loadRevision(id);
      row.insertAdjacentHTML("afterend", revDetailRow(id));
    }
    row.setAttribute("aria-expanded", String(revOpen.has(id)));
  };
  document.addEventListener("click", (e) => {
    const row = e.target.closest?.(".revisions tr.rev-row");
    if (row) toggle(row);
  });
  document.addEventListener("keydown", (e) => {
    const row = e.target.closest?.(".revisions tr.rev-row");
    if (row && e.target === row && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      toggle(row);
    }
  });
}

async function loadRevision(id) {
  revInfo.set(id, { loading: true });
  try {
    const data = await submissionDetail(id);
    /* The one before it, to say what changed; a refusal just leaves that out. */
    const prev = data.previousId ? await submissionDetail(data.previousId).catch(() => null) : null;
    revInfo.set(id, { data, prev });
  } catch (err) {
    revInfo.set(id, { note: err.message || "Could not load this revision." });
  }
  /* Redraw every open copy of it (the row may be in the inline panel and the overlay). */
  for (const cell of document.querySelectorAll(`tr.rev-detail[data-rev-detail="${CSS.escape(id)}"]`)) {
    cell.outerHTML = revDetailRow(id);
  }
}

/* A revision's fields as [group, label, value] rows, the shape both the facts and
   the comparison read. */
function revisionFields(d) {
  const yn = (v) => (v == null ? null : v ? "Yes" : "No");
  const L = d.listing;
  return [
    ["Submission", "Status", d.status],
    ["Submission", "Review", d.reviewStatus],
    ["Submission", "Release type", d.releaseType],
    ["Submission", "Release status", d.releaseStatus],
    ["Submission", "Published", d.publishDate],
    ["Submission", "Approved automatically", yn(d.autoApproved)],
    ["Submission", "First release", yn(d.isInitial)],
    ["Submission", "Previous revision", d.previousId],
    ["Build", "Version", d.binary?.version],
    ["Build", "Mode", d.binary?.appMode],
    ["Build", "Release status", d.binary?.releaseStatus],
    ["Build", "Binary ID", d.binary?.id],
    ["Store listing", "Publisher", L.publisher],
    ["Store listing", "Website", L.website],
    ["Store listing", "Category", L.category],
    ["Store listing", "Genres", L.genres.join(", ")],
    ["Store listing", "Comfort", L.comfort],
    ["Store listing", "Play area", L.playArea],
    ["Store listing", "Internet", L.internet],
    ["Store listing", "Subscription", L.subscription],
    ["Store listing", "Early access", L.earlyAccess],
    ["Store listing", "Languages", L.languages.join(", ")],
    ["Store listing", "Age rating certificate", L.iarc],
  ];
}

function revDetailRow(id) {
  const info = revInfo.get(id);
  let body;
  if (!info || info.loading) body = `<p class="muted">Loading…</p>`;
  else if (info.note) body = `<p class="warn">${esc(info.note)}</p>`;
  else {
    const now = revisionFields(info.data);
    const groups = [];
    for (const [g, label, value] of now) {
      let grp = groups.find(([t]) => t === g);
      if (!grp) groups.push((grp = [g, []]));
      grp[1].push([label, value]);
    }
    /* What differs from the revision before in its build and listing, field by
       field. Its own state and dates always differ, and so do the identifiers, so
       those are left out. */
    let changes = "";
    if (info.prev) {
      const before = new Map(revisionFields(info.prev).map(([g, l, v]) => [`${g}|${l}`, v]));
      const diff = now.filter(
        ([g, l, v]) => g !== "Submission" && l !== "Binary ID" && (v || null) !== (before.get(`${g}|${l}`) || null)
      );
      changes = diff.length
        ? `<h4>Changed since the revision before</h4><ul class="rev-changes">${diff
            .map(
              ([g, l, v]) =>
                `<li><span class="rev-field">${esc(g === "Build" ? `Build ${l.toLowerCase()}` : l)}</span> ${esc(before.get(`${g}|${l}`) || "—")} → ${esc(v || "—")}</li>`
            )
            .join("")}</ul>`
        : `<p class="hint">Nothing in its build or listing changed since the revision before.</p>`;
    } else if (info.data.previousId) {
      changes = `<p class="hint">The revision before it could not be read, so what changed is not shown.</p>`;
    }
    body = `${factGroups(groups)}${changes}`;
  }
  return `<tr class="detail rev-detail" data-rev-detail="${esc(id)}"><td colspan="4"><div class="rev-body">${body}</div></td></tr>`;
}

function initOrgs() {
  el.orgGo.addEventListener("click", runOrgApps);
  el.orgId.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      runOrgApps();
    }
  });

  /* The known-org dropdown fills the box and looks the org up in one choice,
     then resets so the same one can be picked again. */
  el.orgPick.addEventListener("change", () => {
    if (!el.orgPick.value) return;
    el.orgId.value = el.orgPick.value;
    el.orgPick.value = "";
    runOrgApps();
  });
  /* The whole list is fetched once; the platform, the filter box and the sort
     all work on what is already loaded, so they are instant and need no second
     request. */
  el.orgPlatform.addEventListener("change", renderAll);
  el.orgQ.addEventListener("input", renderSoon);
  el.orgSort.addEventListener("change", renderAll);
  el.checkOrg.addEventListener("click", () =>
    checkList(orgVisible(), el.checkOrg, "Check shown")
  );
}

/* ---------- default apps ---------- */

/* Filtered by the box and sorted, all on the already-fetched list. */
function defaultVisible() {
  const q = el.defaultQ.value.trim().toLowerCase();
  return sorted(defaultList.filter((a) => matches(a, q)), el.defaultSort.value);
}

function initDefault() {
  /* RIFT and LAGUNA (Rift S) are the PC store; the default set is asked against
     the 6DOF store node, so a Rift pick only ever comes back empty. Leave them
     out here — the store search picker still carries them. */
  const pc = (value) => value === "RIFT" || value === "LAGUNA";
  for (const [value, label] of HMD_TYPES) {
    if (pc(value)) continue;
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = `${label} (${value})`;
    el.defaultHmd.append(opt);
  }
  /* Default to the headset picked for store search, so the two tabs agree —
     unless that is one of the headsets this picker drops. */
  if (!pc(loadSettings().hmd)) el.defaultHmd.value = loadSettings().hmd;

  for (const [value, label] of DEFAULT_APP_TRIGGERS) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    el.defaultTrigger.append(opt);
  }
  /* Starts on whichever trigger Settings names. */
  el.defaultTrigger.value = loadSettings().defaultTrigger;

  el.defaultGo.addEventListener("click", runDefaultApps);
  /* The list is fetched once; the filter box and sort work on what is loaded. */
  el.defaultQ.addEventListener("input", renderSoon);
  el.defaultSort.addEventListener("change", renderAll);
  el.checkDefault.addEventListener("click", () =>
    checkList(defaultVisible(), el.checkDefault, "Check shown")
  );

}

async function runDefaultApps() {
  if (defaultLoading) return;

  defaultAsked = true;
  defaultLoading = true;
  defaultNote = "";
  el.defaultGo.disabled = true;
  el.defaultGo.textContent = "Loading…";
  renderAll();

  try {
    defaultList = await defaultApps(el.defaultHmd.value, el.defaultTrigger.value);
  } catch (err) {
    defaultList = [];
    defaultNote = err.message || "Could not load the default apps.";
  } finally {
    defaultLoading = false;
    el.defaultGo.disabled = false;
    el.defaultGo.textContent = "Get default apps";
    renderAll();
  }
}

/* ---------- horizon+ ---------- */

/* Narrowed to one section, filtered by the box and sorted — all on the
   already-fetched list. */
function plusVisible() {
  const q = el.plusQ.value.trim().toLowerCase();
  const pick = el.plusPick.value;
  return sorted(
    plusState.rows.filter((a) => (!pick || a.plusSections?.includes(pick)) && matches(a, q)),
    el.plusSort.value
  );
}

function initPlus() {
  el.plusGo.addEventListener("click", runHorizonPlus);
  el.plusQ.addEventListener("input", renderSoon);
  el.plusPick.addEventListener("change", renderAll);
  el.plusSort.addEventListener("change", renderAll);
  el.checkPlus.addEventListener("click", () =>
    checkList(plusVisible(), el.checkPlus, "Check shown")
  );
}

async function runHorizonPlus() {
  if (plusState.loading) return;
  Object.assign(plusState, { asked: true, loading: true, note: "" });
  el.plusGo.disabled = true;
  el.plusGo.textContent = "Loading…";
  renderAll();

  try {
    /* The Store tab's sections, each loaded in full; the subscription's own list
       says which games this account has claimed. Either alone is enough. */
    const [sections, own] = await Promise.all([
      horizonPlusSections().catch(() => []),
      horizonPlus().catch(() => []),
    ]);
    const claimedIds = new Set(own.filter((a) => a.claimed).map((a) => a.id));
    const byId = new Map();
    const others = [];
    const parts = await mapLimit(sections, 3, (s) => horizonPlusSection(s.id).catch(() => ({ apps: [], others: [] })));
    sections.forEach((s, i) => {
      for (const app of parts[i].apps) {
        const row = byId.get(app.id) ?? { ...app, plusSections: [], plusNames: [] };
        row.plusSections.push(s.id);
        row.plusNames.push(s.name);
        row.claimed = row.claimed || app.claimed || claimedIds.has(app.id);
        byId.set(app.id, row);
      }
      for (const o of parts[i].others) others.push({ ...o, section: s.name, sectionId: s.id });
    });
    /* No sections came back (no Meta sign-in, say): the subscription's own two
       lists, this month's games and the catalog, which the access token reads. */
    if (!sections.length) {
      for (const a of own) byId.set(a.id, { ...a, plusSections: [a.plus], plusNames: [a.plus === "monthly" ? "This month's games" : "Games catalog"] });
    }
    plusState.sections = sections.length
      ? sections
      : [{ id: "monthly", name: "This month's games" }, { id: "catalog", name: "Games catalog" }];
    plusState.rows = [...byId.values()];
    plusState.others = others;
    el.plusPick.replaceChildren(new Option("Every section", ""), ...plusState.sections.map((s) => new Option(s.name, s.id)));
    if (!plusState.rows.length && !others.length) throw new Error("the store returned no Horizon+ catalog for this account");
  } catch (err) {
    plusState.rows = [];
    plusState.others = [];
    plusState.note = err.message || "Could not load the Horizon+ games.";
  } finally {
    plusState.loading = false;
    el.plusGo.disabled = false;
    el.plusGo.textContent = "Get Horizon+ games";
    renderAll();
    syncRelayNote();
  }
}

/* What Horizon+ carries that is not a Quest app — Xbox cloud games, movies and
   series — in its own table under the games, narrowed by the same section picker
   and filter box. */
function renderPlusOthers() {
  if (!el.plusOtherRows) return;
  const q = el.plusQ.value.trim().toLowerCase();
  const pick = el.plusPick.value;
  const shown = plusState.others.filter((o) => (!pick || o.sectionId === pick) && (!q || o.title.toLowerCase().includes(q)));
  const art = loadSettings().images;
  el.plusOtherRows.innerHTML = shown
    .map(
      (o) => `<tr>
        <td class="name">${art ? (o.image ? `<img class="art" src="${esc(o.image)}" alt="" loading="lazy">` : `<span class="art art-fill" aria-hidden="true"></span>`) : ""}<span class="ex-title">${esc(o.title)}<span class="ex-kind">${esc(o.kind)}</span></span></td>
        <td>${esc(o.section)}</td>
        <td class="ex-detail">${esc([o.genres.slice(0, 3).join(", "), o.note].filter(Boolean).join(" · ") || "—")}</td>
      </tr>`
    )
    .join("");
  el.plusOthers.hidden = !shown.length;
}

/* ---------- store front ---------- */

/* The section on show, filtered by the box and sorted — on what is loaded. */
function storeVisible() {
  const q = el.storeQ.value.trim().toLowerCase();
  return sorted(storeState.rows.filter((a) => matches(a, q)), el.storeSort.value);
}

function initStore() {
  for (const [value, label] of HMD_TYPES) {
    el.storeHmd.append(new Option(`${label} (${value})`, value));
  }
  el.storeHmd.value = loadSettings().hmd;

  /* Get store asks for the front of the headset picked; the tab and section
     pickers then work within what it listed. */
  el.storeGo.addEventListener("click", () => runStoreFront(null));
  el.storeView.addEventListener("change", () => runStoreFront(el.storeView.value || null));
  el.storeSection.addEventListener("change", () => loadStoreSection(el.storeSection.value));
  el.storeMore.addEventListener("click", moreStoreSection);
  el.storeQ.addEventListener("input", renderSoon);
  el.storeSort.addEventListener("change", renderAll);
  el.checkStore.addEventListener("click", () =>
    checkList(storeVisible(), el.checkStore, "Check shown")
  );
}

/** Fetch the store front for the picked headset (or one of its tabs), then its first section. */
async function runStoreFront(viewId) {
  if (storeState.loading) return;
  const hmd = viewId ? storeState.hmd : el.storeHmd.value;
  Object.assign(storeState, {
    asked: true, loading: true, note: "", rows: [], cursor: null, section: null,
  });
  el.storeGo.disabled = true;
  el.storeGo.textContent = "Loading…";
  el.storeView.disabled = true;
  el.storeSection.disabled = true;
  renderAll();

  try {
    /* The charts belong to the headset, not to a store tab, so switching tabs keeps them. */
    const [front, charts] = await Promise.all([
      storeFront(hmd, viewId),
      viewId ? storeState.charts : topCharts(hmd).catch(() => []),
    ]);
    Object.assign(storeState, { front, charts, hmd });

    el.storeView.replaceChildren(...front.views.map((v) => new Option(v.name, v.id)));
    el.storeView.hidden = front.views.length < 2;
    if (front.viewId) el.storeView.value = front.viewId;

    const options = (list) => list.map((s) => new Option(s.layout ? `${s.name} — ${s.layout}` : s.name, s.id));
    const group = (label, list) => {
      const g = document.createElement("optgroup");
      g.label = label;
      g.append(...options(list));
      return g;
    };
    /* With a Meta sign-in, the headset Store's own picks for this account too. */
    const { frlToken } = loadSettings();
    const forYou = (frlToken || "").trim() ? [FOR_YOU_SECTION] : [];
    el.storeSection.replaceChildren(
      ...(charts.length || forYou.length
        ? [group("Sections", front.sections), ...(forYou.length ? [group("For you", forYou)] : []), ...(charts.length ? [group("Top charts", charts)] : [])]
        : options(front.sections))
    );
    if (!front.sections.length) storeState.note = "The store lists no sections for this headset.";
  } catch (err) {
    storeState.front = null;
    storeState.charts = [];
    storeState.note = err.message || "Could not load the store front.";
  } finally {
    storeState.loading = false;
    el.storeGo.disabled = false;
    el.storeGo.textContent = "Get store";
    el.storeView.disabled = false;
    el.storeSection.disabled = !storeState.front?.sections.length;
    renderAll();
    syncRelayNote();
  }

  const first = storeState.front?.sections[0];
  if (first) loadStoreSection(first.id);
}

/** List one section's apps from the top. */
function loadStoreSection(id) {
  const section = [...(storeState.front?.sections ?? []), ...storeState.charts, FOR_YOU_SECTION].find((s) => s.id === id);
  if (!section) return;
  Object.assign(storeState, { section, rows: [], cursor: null, note: "" });
  el.storeSection.value = id;
  fetchStorePage(el.storeSection);
}

function moreStoreSection() {
  if (storeState.cursor) fetchStorePage(el.storeMore);
}

/* One page of the section on show, appended. `button` is the control that
   asked, which says it is working in its own label. */
async function fetchStorePage(button) {
  if (storeState.loading || !storeState.section) return;
  const { section, hmd, cursor } = storeState;
  const label = button.tagName === "BUTTON" ? button.textContent : null;
  storeState.loading = true;
  /* Every control that would start another fetch waits for this one: a section
     picked mid-page used to find the store busy and stay empty. */
  const controls = [button, el.storeGo, el.storeView, el.storeSection];
  const wasDisabled = controls.map((c) => c.disabled);
  for (const c of controls) c.disabled = true;
  if (label) button.textContent = "Loading…";
  renderAll();

  try {
    const page = await storeSection(section.id, hmd, cursor, storeState.rows.length);
    /* A reply for a section that is no longer on show is dropped. */
    if (storeState.section !== section) return;
    const have = new Set(storeState.rows.map((a) => a.id));
    storeState.rows.push(...page.apps.filter((a) => !have.has(a.id)));
    storeState.cursor = page.cursor;
  } catch (err) {
    storeState.note = err.message || "Could not load this section.";
  } finally {
    storeState.loading = false;
    controls.forEach((c, i) => (c.disabled = c === button ? false : wasDisabled[i]));
    if (label) button.textContent = label;
    renderAll();
    syncRelayNote();
  }
}

/* ---------- wishlist ---------- */

/* What is loaded, filtered by the box and sorted. */
function wishVisible() {
  const q = el.wishQ.value.trim().toLowerCase();
  return sorted(wishState.rows.filter((a) => matches(a, q)), el.wishSort.value);
}

function initWishlist() {
  el.wishGo.addEventListener("click", () => fetchWishPage(el.wishGo, true));
  el.wishMore.addEventListener("click", () => wishState.cursor && fetchWishPage(el.wishMore, false));
  el.wishQ.addEventListener("input", renderSoon);
  el.wishSort.addEventListener("change", renderAll);
  el.checkWish.addEventListener("click", () =>
    checkList(wishVisible(), el.checkWish, "Check shown")
  );
}

/* A page of the wishlist: from the top when `fresh`, else the next one. */
async function fetchWishPage(button, fresh) {
  if (wishState.loading) return;
  if (fresh) Object.assign(wishState, { rows: [], cursor: null });
  const label = button.textContent;
  Object.assign(wishState, { asked: true, loading: true, note: "" });
  button.disabled = true;
  button.textContent = "Loading…";
  renderAll();

  try {
    const page = await wishlist(undefined, wishState.cursor, wishState.rows.length);
    const have = new Set(wishState.rows.map((a) => a.id));
    wishState.rows.push(...page.apps.filter((a) => !have.has(a.id)));
    wishState.cursor = page.cursor;
  } catch (err) {
    wishState.note = err.message || "Could not load your wishlist.";
  } finally {
    wishState.loading = false;
    button.disabled = false;
    button.textContent = label;
    renderAll();
    syncRelayNote();
  }
}

/* ---------- headset (adb) ---------- */

/* The bridge's address lives in adb.js, which is the only thing that talks to
   it; this is passed through so the signature keeps reading sensibly. */
const BRIDGE_URL = null;

function initHeadset() {
  el.adbUsb.addEventListener("click", () => connectHeadset("usb"));
  el.adbWireless.addEventListener("click", () => connectHeadset("wireless"));
  el.adbAddr.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      connectHeadset("wireless");
    }
  });
  el.adbDisconnect.addEventListener("click", disconnectHeadset);
  el.adbPair.addEventListener("click", pairHeadset);
  el.adbTcpip.addEventListener("click", switchHeadsetToWireless);
  el.adbPairCode.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      pairHeadset();
    }
  });
  el.adbQ.addEventListener("input", renderSoon);
  el.adbSort.addEventListener("change", renderAll);
  renderHeadset();
}

function adbSay(text, bad = false) {
  el.adbState.textContent = text;
  el.adbState.classList.toggle("bad", bad);
}

/* Switch the cabled headset to network mode and prefill where to reach it. The
   headset has to be connected over the cable first — this is a command sent to
   it, not a way of finding one. */
async function switchHeadsetToWireless() {
  if (!adb) {
    adbSay("Plug the headset in and press Find headsets first.", true);
    return;
  }
  el.adbTcpip.disabled = true;
  adbSay("Switching the headset to wireless…");

  try {
    const { switchToWireless, connectWireless, deviceInfo } = await import(
      "./adb.js?v=149"
    );
    const address = await switchToWireless(adb);

    if (!address) {
      adbSay(
        "Switched to wireless, but its address could not be read — find it " +
          "under Settings → Wi-Fi on the headset, then use Connect wirelessly."
      );
      el.adbTcpip.disabled = false;
      return;
    }

    el.adbAddr.value = address;

    /* Take the wireless connection now, while the cable is still in. The
       session was pointing at the USB serial, and that serial stops existing
       the moment the cable comes out — carrying on with it is what produced
       "device not found" on everything afterwards. */
    adbSay(`Connecting to ${address}…`);
    adb = await connectWireless(null, address);
    const info = await deviceInfo(adb);
    adbSay(
      `Connected to ${info.model} over wireless at ${address}. ` +
        `You can unplug the cable now.`
    );
    await loadHeadsetApps();
  } catch (err) {
    adbSay(err.message || "Could not switch to wireless.", true);
  }

  el.adbTcpip.disabled = false;
}

/* Pairing is not connecting: it leaves a key behind and nothing else. The
   connect step still has to happen, on the other port the headset shows. */
async function pairHeadset() {
  if (adbBusy) return;
  adbBusy = true;
  el.adbPair.disabled = true;

  try {
    const { pairDevice } = await import("./adb.js?v=149");
    const message = await pairDevice(
      el.adbPairAddr.value,
      el.adbPairCode.value,
      { onStage: adbSay }
    );
    adbSay(
      `${message} Now connect with the address under “IP address & Port”.`
    );
    el.adbPairCode.value = "";
    el.adbAddr.focus();
  } catch (err) {
    adbSay(err.message || "Could not pair.", true);
  } finally {
    adbBusy = false;
    el.adbPair.disabled = false;
  }
}

async function connectHeadset(how) {
  if (adbBusy || adb) return;
  adbBusy = true;
  el.adbUsb.disabled = true;
  el.adbWireless.disabled = true;
  adbSay(how === "usb" ? "Waiting for a headset to be chosen…" : "Reaching the bridge…");

  try {
    const { connectUsb, connectWireless, deviceInfo } = await import("./adb.js?v=149");
    const onStage = (text) => adbSay(text);
    adb = how === "usb"
      ? await connectUsb({ onStage })
      : await connectWireless(BRIDGE_URL, el.adbAddr.value, { onStage });

    const info = await deviceInfo(adb);
    adbSay(
      `Connected to ${info.model}${info.release ? ` — Android ${info.release}` : ""}.`
    );
    el.adbDisconnect.hidden = false;
    await loadHeadsetApps();
  } catch (err) {
    adb = null;
    /* The picker closing without a choice is not a failure worth shouting
       about — it is what pressing Cancel does. */
    const message = /no headset chosen|No device selected/i.test(err.message ?? "")
      ? "No headset chosen."
      : err.message || "Could not connect.";
    adbSay(message, !/No headset chosen/.test(message));
  } finally {
    adbBusy = false;
    el.adbUsb.disabled = false;
    el.adbWireless.disabled = false;
    renderHeadset();
  }
}

async function disconnectHeadset() {
  try {
    await adb?.close();
  } catch {}
  adb = null;
  adbInstalled = [];
  adbApps = [];
  el.adbDisconnect.hidden = true;
  el.adbOut.replaceChildren();
  adbSay("Not connected.");
  renderHeadset();
}

async function loadHeadsetApps() {
  if (!adb && !IN_APP) return;
  headsetAsked = true;
  el.adbCount.textContent = "Asking the headset what it has installed…";
  try {
    if (IN_APP) {
      adbInstalled = JSON.parse(window.MetaDBApp.installedApps());
    } else {
      const { installedApps } = await import("./adb.js?v=149");
      adbInstalled = await installedApps(adb);
    }

    /* Anything the library does not cover is asked about once. The answers are
       kept beside the list rather than on its entries: the list is read afresh
       on every pass (after every install), and so would ask again each time. */
    const owned = ownedByPackage();
    const missing = adbInstalled
      .filter((a) => !owned.has(a.packageName) && !packageAnswers.has(a.packageName))
      .map((a) => a.packageName);

    if (missing.length) {
      el.adbCount.textContent = `Naming ${missing.length} packages…`;
      try {
        const known = await lookupPackages(missing);
        for (const pkg of missing) packageAnswers.set(pkg, known.get(pkg) ?? null);
      } catch {
        /* Without a logged-in token the names do not arrive. Those packages
           have no store ID either, so they are not listed at all. */
      }
    }
    for (const entry of adbInstalled) {
      const match = packageAnswers.get(entry.packageName);
      if (match) entry.resolved = match;
    }
    /* A store app installed from an APK is named now, but has no art: the
       library is where art comes from. Ask the store for it, in the app only. */
    if (IN_APP) {
      const known = new Map(adbInstalled.filter((a) => a.resolved).map((a) => [a.packageName, a.resolved]));
      await fillStoreArt([...known.keys()], known);
    }
  } catch (err) {
    adbInstalled = [];
    adbSay(`Could not list the installed apps: ${err.message}`, true);
  }
  resolveHeadsetApps();
  renderHeadset();
}

/* The library, keyed by package. Read fresh each time rather than cached: the
   entitlements often arrive after the headset list, and this is what lets the
   rows fill in when they do. */
function ownedByPackage() {
  /* Across every loaded library, not just the one on screen, so a headset app is
     still matched to its entitlement when the PC library is the one displayed. */
  return new Map(
    [...ownedAcross.values()].filter((a) => a.packageName).map((a) => [a.packageName, a])
  );
}

/**
 * Turn what the headset reported into rows.
 *
 * Only apps the store knows are listed. A headset carries plenty that no store
 * entry exists for — sideloaded builds, system pieces — and there is nothing
 * this tab can do with one: no build history to offer, nothing to install.
 */
function resolveHeadsetApps() {
  const owned = ownedByPackage();

  adbApps = adbInstalled
    .map((a) => {
      const mine = owned.get(a.packageName);
      const match = a.resolved;
      const id = mine?.id ?? match?.id ?? null;
      if (!id) return null;

      return {
        id,
        packageName: a.packageName,
        name: mine?.name || match?.name || storeArt.get(a.packageName)?.name || a.label || a.packageName,
        platform: mine?.platform ?? match?.platform ?? null,
        image: mine?.image ?? storeArt.get(a.packageName)?.image ?? null,
        channels: [],
        /* An entitlement already knows the build the account may install, so
           the Latest columns are filled before any check runs; a check then
           replaces it with the live answer. */
        latest: mine?.latest ?? null,
        /* In the account's library — what the green edge means everywhere. */
        inLibrary: Boolean(mine),
        onHeadset: true,
        installedVersion: a.version,
        installedVersionCode: a.versionCode,
      };
    })
    .filter(Boolean);

  /* The rest, in the headset app, are listed on their own under Unknown sources:
     nothing to offer for them, but they are on the headset all the same. */
  const listed = new Set(adbApps.map((a) => a.packageName));
  adbSide = IN_APP
    ? adbInstalled
        .filter((a) => !listed.has(a.packageName))
        .map((a) => ({ ...a, name: a.label || a.packageName }))
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];
}

/* The headset list is not a store listing, so it does not use the store row.
   What matters here is one comparison — what is on the headset against what the
   store has — and the columns are only that. Opening a row is the same panel
   every other tab opens. */
function adbRow(app) {
  const key = openKey("adb", app);
  const latest = results.get(keyOf(app))?.latest ?? app.latest ?? null;
  const showArt = loadSettings().images;

  const tr = document.createElement("tr");
  tr.className = "app";
  tr.dataset.id = keyOf(app);
  tr.tabIndex = 0;
  tr.setAttribute("aria-expanded", String(open.has(key)));
  tr.innerHTML = `
    <td class="name">${
      /* The store's icon, else the one the headset itself has installed. */
      showArt && (appArt(app) || dgHeadsetIcon(app.packageName))
        ? `<img class="art" src="${esc(appArt(app) || dgHeadsetIcon(app.packageName))}" alt="" loading="lazy">`
        : rowArt(app, showArt)
    }${esc(app.name)}</td>
    <td class="num">${esc(app.installedVersion ?? "—")}</td>
    <td class="num c-build">${app.installedVersionCode ?? "—"}</td>
    <td class="num">${esc(latest?.version ?? "—")}</td>
    <td class="num c-build">${latest?.versionCode ?? "—"}</td>`;

  const toggle = (e) => {
    open.has(key) ? open.delete(key) : open.add(key);
    focusId = keyOf(app);
    focusScope = e.currentTarget.closest("tbody");
    renderAll();
  };
  tr.addEventListener("click", toggle);
  tr.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle(e);
    }
  });
  return tr;
}

/* Behind the store: the headset is on an older build than the latest known. */
function adbBehind(app) {
  const latest = results.get(keyOf(app))?.latest ?? app.latest ?? null;
  return Boolean(
    app.installedVersionCode &&
      latest?.versionCode &&
      app.installedVersionCode < latest.versionCode
  );
}

function adbVisible() {
  const q = el.adbQ.value.trim().toLowerCase();
  const list = adbApps.filter(
    (a) =>
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.packageName.toLowerCase().includes(q)
  );

  const byName = (a, b) => a.name.localeCompare(b.name);
  switch (el.adbSort.value) {
    case "za":
      return [...list].sort((a, b) => -byName(a, b));
    case "behind":
      return [...list].sort(
        (a, b) => Number(adbBehind(b)) - Number(adbBehind(a)) || byName(a, b)
      );
    case "installed":
      return [...list].sort(
        (a, b) => (b.installedVersionCode ?? 0) - (a.installedVersionCode ?? 0)
      );
    default:
      return [...list].sort(byName);
  }
}

function buildAdbRows() {
  const shown = adbVisible();

  const out = [];
  for (const app of shown) {
    out.push(adbRow(app));
    /* Five columns here, not the store table's eight. */
    if (open.has(openKey("adb", app))) out.push(detailRow(app, 5));
  }
  el.adbRows.replaceChildren(...out);

  el.adbEmpty.hidden = shown.length > 0;
  el.adbEmpty.textContent = !adb
    ? "Connect a headset to list what it has installed."
    : adbApps.length
      ? "Nothing matches."
      : adbInstalled.length
        ? "None of the installed apps are in the store — nothing here to put an older build on."
        : "Nothing installed that the headset will list.";

  const hidden = adbInstalled.length - adbApps.length;
  el.adbCount.textContent = adbApps.length
    ? `${shown.length === adbApps.length ? adbApps.length : `${shown.length} of ${adbApps.length}`} ` +
      `app${adbApps.length === 1 ? "" : "s"} from the store` +
      (hidden > 0 ? `, ${hidden} without one hidden` : "") +
      `. Open one to see every build, and install an older one.`
    : "";
}

/* Kept as its own name for the places that mean "the headset list changed". */
function renderHeadset() {
  buildAdbRows();
}

/* Put the build list back where it was. The row is rebuilt from scratch after a
   refresh, so the element holding the scroll position is a different one by the
   time this runs — it is found again by the app it belongs to, in the row and
   in the overlay, whichever is open. */
function restoreBuildScroll(app, top) {
  if (!top) return;
  const row = el.adbRows.querySelector(`tr.app[data-id="${keyOf(app)}"]`);
  const panels = [row?.nextElementSibling, stageEl()].filter(Boolean);
  for (const panel of panels) {
    const scroller = panel.querySelector?.(".versions-out .vscroll");
    if (scroller) scroller.scrollTop = top;
  }
}

/* Put one build on the headset.
 *
 * The APK comes from the store through the relay, exactly as the Download
 * button gets it; adb then installs it. Going backwards needs the uninstall
 * first — Android will not replace a build with a lower one — and that is
 * confirmed rather than assumed, because it takes the app's data with it.
 */
async function installBuild(app, { installBuild: binaryId, version, code }, button) {
  if (IN_APP) {
    appInstall(app, binaryId, version, button);
    return;
  }
  if (!adb) {
    adbSay("Connect a headset first.", true);
    return;
  }
  if (!canDownload()) {
    adbSay("Downloads need your oc_ac_at account token, set on the Settings page.", true);
    return;
  }

  const older =
    app.installedVersionCode && Number(code) < app.installedVersionCode;

  if (older) {
    const sure = window.confirm(
      `Put ${app.name} back to ${version}?\n\n` +
        `${app.packageName} will be uninstalled first, which deletes its saved ` +
        `data on the headset. This cannot be undone.`
    );
    if (!sure) return;
  }

  /* Refreshing after the install rebuilds the row, and with it the panel and
     the whole build table — which would otherwise drop the reader back to the
     top of a list they had scrolled a long way down. */
  const scrolledTo =
    button.closest(".versions-out")?.querySelector(".vscroll")?.scrollTop ?? 0;

  const label = button.textContent;
  button.disabled = true;
  const say = (text) => {
    button.textContent = text;
    adbSay(`${app.name}: ${text}`);
  };

  try {
    say("Downloading…");
    const res = await fetch(downloadURL(binaryId));
    if (!res.ok) throw new Error(`the store returned ${res.status}`);
    const blob = await res.blob();

    const { installApk, uninstall, pushObb } = await import("./adb.js?v=149");

    if (older) {
      say("Uninstalling…");
      await uninstall(adb, app.packageName);
    }

    await installApk(adb, blob, { onProgress: say });

    /* A build with an expansion file is no use without it, and the uninstall
       above takes the old one with it. The same pairing the build table shows
       with its OBB link beside the download. */
    const obb = obbs.get(String(binaryId));
    if (obb) {
      say("Downloading the expansion file…");
      const obbRes = await fetch(downloadURL(obb));
      if (!obbRes.ok) {
        throw new Error(
          `installed, but the expansion file returned ${obbRes.status}`
        );
      }
      await pushObb(adb, app.packageName, code, await obbRes.blob(), {
        onProgress: say,
      });
    }

    adbSay(
      `${app.name} is now on ${version}${obb ? ", expansion file and all" : ""}.`
    );
    await loadHeadsetApps();
    restoreBuildScroll(app, scrolledTo);
  } catch (err) {
    adbSay(`${app.name}: ${err.message}`, true);
    button.textContent = label;
    button.disabled = false;
    syncRelayNote();
    return;
  }

  button.textContent = label;
  button.disabled = false;
  syncRelayNote();
}

/* ---------- installing inside the headset app ----------
   The same job as installBuild above, done by the app itself rather than over
   adb: it downloads the build, works out from the APK whether this is a fresh
   install, an upgrade or a step back, asks before uninstalling (which takes the
   app's data with it), and puts the expansion file where the game looks. It
   reports back through window.metadbInstall; the button carries the progress,
   as every working button here does. */
const appInstalls = new Map();

/* ---------- the headset app's own dialog and notices ----------
   In place of the browser's confirm and alert, which in a headset are a grey
   system box that does not look like anything else here. */
function uiConfirm({ title, text, list = [], yes = "OK", no = "Cancel", danger = false }) {
  /* Focus goes back to where it was before the first question, not to the dialog. */
  const superseding = Boolean(dialogPending);
  dialogPending?.(false);
  const box = document.getElementById("uiDialog");
  const yesBtn = document.getElementById("uiDialogYes");
  const noBtn = document.getElementById("uiDialogNo");
  const ul = document.getElementById("uiDialogList");
  document.getElementById("uiDialogTitle").textContent = title;
  document.getElementById("uiDialogText").textContent = text;
  ul.replaceChildren(...list.map((t) => Object.assign(document.createElement("li"), { textContent: t })));
  ul.hidden = !list.length;
  yesBtn.textContent = yes;
  noBtn.textContent = no;
  yesBtn.classList.toggle("ui-danger", danger);
  if (!superseding) dialogReturnFocus = document.activeElement;
  const before = dialogReturnFocus;
  box.hidden = false;
  (danger ? noBtn : yesBtn).focus();
  return new Promise((resolve) => {
    const finish = (answer) => {
      dialogPending = null;
      box.hidden = true;
      yesBtn.onclick = noBtn.onclick = null;
      box.onkeydown = box.onclick = null;
      before?.focus?.();
      resolve(answer);
    };
    /* Superseded: settle without touching the dialog the new question now owns. */
    dialogPending = (answer) => {
      dialogPending = null;
      resolve(answer);
    };
    yesBtn.onclick = () => finish(true);
    noBtn.onclick = () => finish(false);
    box.onclick = (e) => e.target === box && finish(false);
    box.onkeydown = (e) => e.key === "Escape" && finish(false);
  });
}

/** A short notice in the corner: "ok" (green edge), "bad" (red) or "plain". */
function uiNotice(text, kind = "ok") {
  const host = document.getElementById("uiNotices");
  if (!host) return;
  const n = document.createElement("div");
  n.className = `ui-notice ${kind === "ok" ? "" : kind}`.trim();
  n.setAttribute("role", kind === "bad" ? "alert" : "status");
  n.textContent = text;
  host.append(n);
  setTimeout(() => n.remove(), kind === "bad" ? 9000 : 5000);
}

/* A notice the app left for the page before it reloaded — sign-in's. */
try {
  const left = sessionStorage.getItem("metadb.notice");
  if (left) {
    sessionStorage.removeItem("metadb.notice");
    setTimeout(() => uiNotice(left), 300);
  }
} catch {}

/* ---------- history ----------
   What the app did on this headset, newest first. Kept in this headset's own
   storage; it is a log for the reader, not something anything depends on. */
const HISTORY_KEY = "metadb.history";
const HISTORY_MAX = 300;

function readHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function addHistory(entry) {
  try {
    const list = [{ at: Date.now(), ...entry }, ...readHistory()].slice(0, HISTORY_MAX);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list));
  } catch {}
}

/* ---------- recently viewed ----------
   The apps whose panel was opened on this browser, newest first — purely local,
   so the home dashboard has something to show without a request. RECENT_KEY/MAX are
   declared up by WATCH_KEY (init-order rule); squareArt is a hoisted function
   further down, safe to call here. */
function readRecent() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function pushRecent(app) {
  if (!app?.id || !app.name) return;
  try {
    const id = String(app.id);
    const cur = readRecent();
    /* Already the most recent: do nothing, so a re-render of an open panel does
       not churn the list or its timestamps. */
    if (cur[0]?.id === id) return;
    const rest = cur.filter((r) => r.id !== id);
    const entry = { id, name: app.name, image: squareArt(app) ?? app.image ?? null, slug: app.slug ?? null, platform: app.platform ?? null, at: Date.now() };
    localStorage.setItem(RECENT_KEY, JSON.stringify([entry, ...rest].slice(0, RECENT_MAX)));
  } catch {}
}

/**
 * Start a job in the app: install a build (keeping a copy), save one without
 * installing, put a kept one back, or back up what is installed. `key` names
 * the job, and every button carrying data-job="<key>" shows its progress.
 */
/**
 * A press on something already asked for. Waiting in the queue: take it out.
 * Already running: leave it be. Either way the press is handled — true.
 */
function jobPressed(key) {
  const job = appInstalls.get(key);
  if (!job) return false;
  if (job.queued) window.MetaDBApp.dequeue(key);
  return true;
}

function appJob(key, { app = null, button = null, label = null, from = null } = {}) {
  appInstalls.set(key, {
    app,
    from,
    buttons: button ? [button] : [],
    label: label ?? button?.textContent ?? "",
  });
  if (button) {
    button.dataset.job = key;
    button.disabled = true;
    button.textContent = "Starting…";
  }
}

async function appInstall(app, binaryId, version, button, { save = false } = {}) {
  if (!canDownload()) {
    uiNotice("Sign in first: Settings → Sign in with Meta.", "bad");
    return;
  }
  const key = `${save ? "save" : "install"}:${binaryId}`;
  if (jobPressed(key)) return;
  appJob(key, {
    app,
    button,
    from: app.installedVersionCode != null ? { version: app.installedVersion, code: app.installedVersionCode } : null,
  });

  /* A build with an expansion file is no use without it. The channel lookups
     only cover the builds a channel lists, so for any other build ask the store
     about this one exactly, rather than install a game with no data. */
  let obb = obbs.get(String(binaryId)) ?? null;
  const code = button?.dataset.code;
  if (!obb && code) {
    try {
      const info = await binaryDetails(app.id, code);
      if (info.obbId) {
        obb = info.obbId;
        obbs.set(String(binaryId), obb);
      }
    } catch {
      /* No answer is not an answer of "none" — but the APK alone is still
         what was asked for, and the store's own reply decides the rest. */
    }
  }

  const job = JSON.stringify({
    id: key,
    apk: downloadURL(binaryId),
    obb: obb ? downloadURL(obb) : null,
    binaryId: String(binaryId),
    appId: String(app.id ?? ""),
    name: app.name,
    version,
  });
  if (save) window.MetaDBApp.save(job);
  else window.MetaDBApp.install(job);
}

const JOB_WORDS = {
  uninstalled: "Uninstalled",
  imported: "Added APK",
  installed: "Installed",
  updated: "Updated",
  downgraded: "Downgraded",
  restored: "Restored",
  saved: "Saved",
  "backed-up": "Backed up",
};

window.metadbInstall = async (e) => {
  /* The installer asking, before it uninstalls anything. */
  if (e.state === "ask") {
    const yes = await uiConfirm({ title: e.title, text: e.text, yes: e.yes, danger: true });
    window.MetaDBApp.answer(e.askId, yes);
    return;
  }

  const key = String(e.id);
  const job = appInstalls.get(key);
  const buttons = new Set([...(job?.buttons ?? []), ...document.querySelectorAll(`[data-job="${CSS.escape(key)}"]`)]);

  /* Waiting its turn behind another job. The button says where, and stays
     pressable — pressing it again takes the job out of the queue. */
  if (e.state === "queued") {
    const first = job && !job.queued;
    if (job) job.queued = true;
    const place = e.position > 1 ? `Queued (${e.position}${["", "st", "nd", "rd"][e.position] ?? "th"})` : "Queued (next)";
    for (const b of buttons) {
      b.disabled = false;
      b.textContent = place;
      b.title = "Waiting for the install before it — press again to take it out of the queue";
    }
    if (first) uiNotice(`${job.app?.name ?? "That"} is queued — it starts when the one before it finishes.`, "plain");
    return;
  }

  if (e.state === "progress") {
    if (job) job.queued = false;
    for (const b of buttons) {
      b.disabled = true;
      b.textContent = e.text;
    }
    return;
  }

  appInstalls.delete(key);
  for (const b of buttons) {
    if (!b.isConnected) continue;
    b.disabled = false;
    b.textContent = job?.label || b.textContent;
    delete b.dataset.job;
  }

  if (e.state === "done") {
    if (job?.app?.repoOnly && e.packageName) ghLearned(job.app, e.packageName);
    if (job?.app && e.packageName) {
      job.app.packageName = e.packageName;
      if (e.action === "uninstalled") {
        job.app.installedVersionCode = null;
        job.app.installedVersion = null;
      } else if (e.action !== "saved" && e.action !== "backed-up") {
        job.app.installedVersionCode = e.versionCode ?? null;
        job.app.installedVersion = e.version ?? null;
      }
    }
    if (e.action !== "same") {
      addHistory({
        action: e.action,
        name: e.name,
        packageName: e.packageName,
        from: e.prevCode != null ? { version: e.prevVersion ?? null, code: e.prevCode } : null,
        to: e.action === "uninstalled" ? null : { version: e.version, code: e.versionCode },
        backup: e.backup ?? null,
      });
    }
    uiNotice(e.text, e.action === "same" ? "plain" : "ok");
    if (e.action === "imported") {
      dgState.tab = "backups";
      dgState.backupSel = e.packageName;
    }
    if (job?.app) refreshRow(job.app);
    dgAfterJob();
    return;
  }

  /* Turned away because another job is running: said, not logged. */
  if (e.state === "busy") {
    uiNotice(e.text, "plain");
    return;
  }

  /* Cancelled or failed: said, and logged so the History tab tells the story. */
  addHistory({
    action: e.state === "cancelled" ? "cancelled" : "failed",
    name: job?.app?.name ?? null,
    packageName: job?.app?.packageName ?? null,
    from: job?.from ?? null,
    to: null,
    text: e.text,
  });
  uiNotice(`${job?.app?.name ? `${job.app.name}: ` : ""}${e.text}`, e.state === "cancelled" ? "plain" : "bad");
  dgAfterJob();
};

/* ---------- Downgrade: the headset app's home ----------
   Three pages. Apps: everything installed on this headset, and for a store app
   every build it has had, each one a press away — newer or older — with a copy
   kept of anything downloaded. Backups: those copies, installable without a
   download. History: what was done. The same pieces as the rest of the page
   underneath: the installed list is loadHeadsetApps, the builds are a check,
   the work is the app's installer. Unlike the site's screens it reads the list
   as soon as it opens: the list is the whole point of it, and Refresh reads it
   again. */

function initDowngrade() {
  if (!IN_APP) return;
  /* The relay's headers come from the site (app 1.3+), so they update with it. */
  if (appHas("relayHeaders")) {
    ocmsHeaders()
      .then((h) => window.MetaDBApp.setRelayHeaders(JSON.stringify(h)))
      .catch(() => {
        /* Not this time; the app keeps the last set it was given, or its own. */
      });
  }
  el.dgSite.addEventListener("click", () => {
    saveSettings({ layout: "site" });
    go("/apps");
  });
  el.dgRefresh.addEventListener("click", () => dgLoad(true));
  el.dgQ.addEventListener("input", dgRender);
  el.dgSignInBtn.addEventListener("click", () => window.MetaDBApp.signIn("downgrade"));
  el.dgSignOut.addEventListener("click", signOut);
  for (const t of el.dgTabs) {
    t.addEventListener("click", () => {
      dgState.tab = t.dataset.dgTab;
      if (dgState.tab === "backups") dgReadBackups();
      dgRender();
    });
  }
  /* Installed, not installed and unknown sources all open from the one list. */
  el.dgApps.closest(".dg-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-dg-app]");
    if (b) dgSelect(b.dataset.dgApp);
  });
  el.dgShowAll.checked = loadSettings().dgAll;
  el.dgShowAll.addEventListener("change", () => {
    saveSettings({ dgAll: el.dgShowAll.checked });
    dgRender();
  });
  el.dgAddRepo.addEventListener("click", () => {
    dgState.selected = "gh:new";
    dgRender();
    el.dgDetail.querySelector("[data-gh-form] input")?.focus();
  });
  /* Linking a repo: to the app on show, or a new entry from + GitHub. */
  el.dgDetail.addEventListener("submit", (e) => {
    const form = e.target.closest("[data-gh-form]");
    if (!form) return;
    e.preventDefault();
    const app = dgApp(dgState.selected);
    if (!app) return;
    const repo = parseRepo(form.elements.repo.value);
    if (!repo) {
      const note = el.dgDetail.querySelector("[data-gh-note]");
      if (note) note.textContent = "That is not a GitHub repo — give it as owner/repo, or paste its github.com link.";
      return;
    }
    const repos = readRepos();
    const key = app.adding ? `gh:${repo}` : app.packageName;
    repos[key] = { repo, name: app.adding ? repo.split("/")[1] : app.name };
    saveRepos(repos);
    if (app.adding) dgState.selected = key;
    ghLoad(repo);
  });
  el.dgDetail.addEventListener("click", (e) => {
    const app = dgApp(dgState.selected);
    if (!app) return;
    const ghIn = e.target.closest("[data-gh-install]");
    if (ghIn) return ghInstall(app, ghIn.dataset.ghInstall, ghIn);
    const ghSave = e.target.closest("[data-gh-save]");
    if (ghSave) return ghInstall(app, ghSave.dataset.ghSave, ghSave, { save: true });
    if (e.target.closest("[data-gh-refresh]")) return ghLoad(repoOf(app), true);
    if (e.target.closest("[data-gh-unlink]")) {
      const repos = readRepos();
      delete repos[app.repoOnly ? app.key : app.packageName];
      saveRepos(repos);
      if (app.repoOnly) dgState.selected = null;
      return dgRender();
    }
    if (e.target.closest("[data-restore], [data-delete-backup]")) return dgBackupClick(e);
    const un = e.target.closest("[data-uninstall]");
    if (un) return dgUninstall(app, un);
    const install = e.target.closest("[data-install-build]");
    if (install) return installBuild(app, install.dataset, install);
    const save = e.target.closest("[data-save-build]");
    if (save) return appInstall(app, save.dataset.saveBuild, save.dataset.version, save, { save: true });
    const backup = e.target.closest("[data-backup-installed]");
    if (backup) {
      const key = `backup:${app.packageName}`;
      if (jobPressed(key)) return;
      appJob(key, { app, button: backup });
      window.MetaDBApp.backup(key, app.packageName, app.name);
    }
  });
  el.dgAddApk.addEventListener("click", () => window.MetaDBApp.addApks());
  el.dgBackupApps.addEventListener("click", (e) => {
    const b = e.target.closest("[data-backup-app]");
    if (!b) return;
    dgState.backupSel = b.dataset.backupApp;
    dgRender();
  });
  el.dgBackupDetail.addEventListener("click", dgBackupClick);
  el.dgHistoryClear.addEventListener("click", async () => {
    if (!readHistory().length) return;
    const sure = await uiConfirm({
      title: "Clear the history?",
      text: "The list of what was installed, saved and backed up is removed. Nothing on the headset changes, and your backups stay.",
      yes: "Clear history",
    });
    if (!sure) return;
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {}
    dgRender();
  });
}

/** Uninstall, asked first in words that say what goes with it. */
async function dgUninstall(app, button) {
  const key = `uninstall:${app.packageName}`;
  if (jobPressed(key)) return;
  const kept = dgState.backups.filter((b) => b.packageName === app.packageName).length;
  const sure = await uiConfirm({
    title: `Uninstall ${app.name}?`,
    text:
      `${app.name} ${app.installedVersion ?? ""} is removed from this headset, and its saved data with it. This cannot be undone. ` +
      (kept
        ? `Your ${plural(kept, "backup")} of it stay${kept === 1 ? "s" : ""} in Backups.`
        : "There is no backup of it — Back up first if you may want this version again."),
    yes: "Uninstall",
    danger: true,
  });
  if (!sure) return;
  appJob(key, {
    app,
    button,
    from: app.installedVersionCode != null ? { version: app.installedVersion, code: app.installedVersionCode } : null,
  });
  window.MetaDBApp.uninstall(key, app.packageName, app.name);
}

/** Install or delete a kept copy — from Backups, or from an app in Apps. */
async function dgBackupClick(e) {
  const restore = e.target.closest("[data-restore]");
  const del = e.target.closest("[data-delete-backup]");
  const id = restore?.dataset.restore ?? del?.dataset.deleteBackup;
  const b = id ? dgState.backups.find((x) => x.id === id) : null;
  if (!b) return;
  if (restore) {
    const key = `restore:${b.id}`;
    if (jobPressed(key)) return;
    const have = installedCode(b.packageName);
    appJob(key, {
      app: { name: b.name, packageName: b.packageName },
      button: restore,
      from: have >= 0 ? { version: installedName(b.packageName), code: have } : null,
    });
    window.MetaDBApp.restore(key, b.id);
    return;
  }
  const sure = await uiConfirm({
    title: `Delete this backup of ${b.name}?`,
    text: `${b.version} (build ${b.versionCode}), ${dgSize(b.size)}. The copy kept on this headset is removed; the app itself is not touched.`,
    yes: "Delete backup",
    danger: true,
  });
  if (!sure) return;
  if (window.MetaDBApp.deleteBackup(b.id)) {
    addHistory({ action: "deleted", name: b.name, packageName: b.packageName, from: null, to: { version: b.version, code: b.versionCode } });
    uiNotice(`Deleted the backup of ${b.name} ${b.version}.`, "plain");
  } else {
    uiNotice("That backup could not be deleted.", "bad");
  }
  dgReadBackups();
  dgRender();
}

/** Signed in: an account token for the lookups, and the account token for downloads. */
function dgSignedIn() {
  const { token, acToken } = loadSettings();
  return Boolean(token && token !== DEFAULT_TOKEN && acToken);
}

/** Sign out, from Downgrade or from Settings: the tokens go, and Meta's login in the app. */
/* Sign out: in the headset app, also clears Meta's login there. On the website,
   only MetaDB's copy of the tokens goes; the browser's own Meta login is Meta's,
   and Sign in with Meta reads it again. */
async function signOut() {
  const sure = await uiConfirm(
    IN_APP
      ? {
          title: "Sign out of Meta?",
          text: "Your tokens are removed from this headset and Meta's login in this app is cleared. Your backups and history stay.",
          yes: "Sign out",
        }
      : {
          title: "Sign out of MetaDB?",
          text: "Your tokens are removed from this browser, and MetaDB goes back to the built-in token. You stay logged in to Meta itself, so Sign in with Meta can fill them in again.",
          yes: "Sign out",
        }
  );
  if (!sure) return;
  if (IN_APP) window.MetaDBApp.signOut();
  saveSettings({ token: "", acToken: "", frlToken: "", upToken: "" });
  el.token.value = "";
  el.acToken.value = "";
  if (el.frlToken) el.frlToken.value = "";
  if (el.updToken) el.updToken.value = "";
  mineList = [];
  ownedAcross = new Map();
  adbApps = [];
  dgState.loaded = false;
  dgState.selected = null;
  dgState.builds.clear();
  syncAppSignIn();
  syncExtSignIn();
  renderAll();
  dgRender();
  uiNotice("Signed out.", "plain");
}

/** Settings' Sign in / Sign out pair, inside the app. */
function syncAppSignIn() {
  if (!IN_APP) return;
  const signed = dgSignedIn();
  document.getElementById("appSignIn").hidden = signed;
  document.getElementById("appSignOut").hidden = !signed;
}

function installedCode(pkg) {
  return Number(window.MetaDBApp.installedVersion(pkg));
}

function installedName(pkg) {
  const a = adbInstalled.find((x) => x.packageName === pkg);
  return a?.version ?? null;
}

function dgApp(pkg) {
  return (
    adbApps.find((a) => a.packageName === pkg) ??
    dgState.more.find((a) => a.packageName === pkg) ??
    dgSideApp(pkg)
  );
}

/** A sideloaded app: no store ID, so no builds — only what it is, and its kept copies. */
function dgSideApp(pkg) {
  if (pkg === "gh:new") return { side: true, adding: true, name: "Versions from GitHub", packageName: null };
  const a = adbSide.find((x) => x.packageName === pkg);
  if (a) {
    return { side: true, packageName: a.packageName, name: a.name, installedVersion: a.version, installedVersionCode: a.versionCode };
  }
  /* A GitHub repo whose app is not on the headset: added before it was installed
     (keyed gh:owner/repo), or one whose app has since been uninstalled. */
  const r = readRepos()[pkg];
  return r
    ? {
        side: true,
        repoOnly: true,
        key: pkg,
        repo: r.repo,
        name: r.name || r.repo,
        packageName: pkg.startsWith("gh:") ? null : pkg,
        installedVersion: null,
        installedVersionCode: null,
      }
    : null;
}

/* ---------- GitHub releases, for apps from unknown sources ----------
   A repo is linked to an app by its package (or, before the app is installed, by
   gh:owner/repo, moved to the package the first time one of its APKs is saved or
   installed). Kept in this headset's localStorage: it is a convenience, and the
   backups themselves remember which repo a copy came from. REPOS_KEY is declared
   up by WATCH_KEY (init-order rule), since the home dashboard reads it on a deep
   link during module setup. */
function readRepos() {
  try {
    return JSON.parse(localStorage.getItem(REPOS_KEY)) ?? {};
  } catch {
    return {};
  }
}

function saveRepos(repos) {
  try {
    localStorage.setItem(REPOS_KEY, JSON.stringify(repos));
  } catch {}
}

/** The repo an app is linked to, if any. */
const repoOf = (app) => (app.repoOnly ? app.repo : app.packageName ? readRepos()[app.packageName]?.repo ?? null : null);

/* ---------- pop-up notifications ----------
   A small stack of dismissible cards, bottom-right, for things worth surfacing
   without taking over the screen — currently a watched app getting a new build
   (see sweepWatch). No library: one node per toast, removed after a while unless
   the pointer is on it, and capped so a big sweep cannot bury the page. Square
   and theme-coloured like the rest of the UI; its fade follows the site's motion
   setting, and how long it lingers is a Settings choice. Hoisted functions, so
   the watchlist sweep can call them regardless of source order. */
const TOAST_LIMIT = 4; // most shown at once; older ones fall off the top

function toast({ title, body, actionLabel, onAction } = {}) {
  if (!el.toasts) return;
  const node = document.createElement("div");
  node.className = "toast";
  node.setAttribute("role", "group");
  node.innerHTML =
    `<button type="button" class="toast__close" aria-label="Dismiss">×</button>` +
    `<div class="toast__title">${esc(title ?? "")}</div>` +
    (body ? `<div class="toast__body">${esc(body)}</div>` : "") +
    (actionLabel
      ? `<div class="toast__actions"><button type="button" class="linkbtn toast__action">${esc(actionLabel)}</button></div>`
      : "");

  const close = () => dismissToast(node);
  node.querySelector(".toast__close").addEventListener("click", close);
  if (actionLabel) {
    node.querySelector(".toast__action").addEventListener("click", () => {
      try {
        onAction?.();
      } finally {
        close();
      }
    });
  }

  /* Linger is a setting; "0" means wait for a dismiss and never time out. The
     timer pauses while the pointer is over the card, so a toast being read — or
     reached for — does not vanish mid-reach. */
  const linger = Number(loadSettings().notifyLinger) || 0;
  let timer = linger ? setTimeout(close, linger) : null;
  node.addEventListener("mouseenter", () => {
    if (timer) clearTimeout(timer);
  });
  node.addEventListener("mouseleave", () => {
    if (linger) timer = setTimeout(close, linger);
  });

  el.toasts.appendChild(node);
  /* Flip to the shown state on the next frame, so the entrance transition runs
     from the off-screen start rather than being skipped on first paint. */
  requestAnimationFrame(() => node.classList.add("is-shown"));

  /* Cap the stack: drop the oldest beyond the limit. */
  const all = el.toasts.querySelectorAll(".toast");
  for (let i = 0; i < all.length - TOAST_LIMIT; i++) dismissToast(all[i]);
}

/** Fade a toast out and remove it once the transition ends — or at once when
    motion is off, so it is never left sitting there invisible. */
function dismissToast(node) {
  if (!node || node.dataset.going) return;
  node.dataset.going = "1";
  node.classList.remove("is-shown");
  node.classList.add("is-going");
  const motion =
    loadSettings().motion && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!motion) {
    node.remove();
    return;
  }
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    node.remove();
  };
  node.addEventListener("transitionend", end, { once: true });
  setTimeout(end, 500); // fallback in case transitionend never fires
}

/** The pop-up a watchlist sweep raises when an app's live build changes. The
    "Open" link jumps to the Watchlist so the reader sees it in context. */
function notifyWatchUpdate(w, prevLatest) {
  const from = prevLatest ?? w.seen;
  const jump =
    from != null && w.latest != null ? `build ${from} → ${w.latest}` : `build ${w.latest}`;
  toast({
    title: `${w.name} — new build`,
    body: jump,
    actionLabel: "View watchlist",
    onAction: () => go("/watchlist"),
  });
}

/* ---------- watchlist ----------
   Apps the reader is tracking for new builds. Kept in this browser's
   localStorage (a convenience, like the GitHub repo links above): a list of
   small records, each remembering the live build last acknowledged ("seen")
   and the newest one a sweep has found ("latest"). An app is "updated" when
   those differ. The sweep reuses check.js's checkApp — no new network code.
   The WATCH_* keys are declared with the top-of-file state (init-order rule). */
function readWatch() {
  try {
    const v = JSON.parse(localStorage.getItem(WATCH_KEY));
    if (!Array.isArray(v)) return [];
    /* Legacy entries tracked seen/latest as version NAMES (no seenVer field).
       Null them so the next check re-baselines on build numbers instead of
       reporting a spurious "new build" from the name↔number type mismatch. */
    return v.map((w) =>
      w && !("seenVer" in w) ? { ...w, seen: null, latest: null, seenVer: null, latestVer: null } : w
    );
  } catch {
    return [];
  }
}

function saveWatch(list) {
  try {
    localStorage.setItem(WATCH_KEY, JSON.stringify(list));
  } catch {}
}

/** An app object for the shared appPanel/detailRow, from a stored watch entry.
    The panel fills the rest in lazily (Check this app, the Store/Builds tabs). */
function appFromWatch(w) {
  return {
    id: w.id,
    name: w.name,
    image: w.image ?? null,
    platform: w.platform ?? null,
    slug: w.slug ?? null,
    packageName: w.packageName ?? null,
  };
}

/* Declared as hoisted functions (not const arrows): updateWatchBadge runs
   during the init sweep, which fires while this module is still being set up,
   so a const here would be in its TDZ (see the init-order note in CLAUDE.md). */
function isWatched(app) {
  return Boolean(app?.id) && readWatch().some((w) => w.id === String(app.id));
}
function watchUpdated(w) {
  return w.latest != null && w.seen != null && w.latest !== w.seen;
}

/** The faded add/remove-from-watchlist square shown at the left of an app row:
    "+" to watch, "−" to unwatch. Styling and alignment live in .watch-toggle. */
function watchToggle(app) {
  const on = isWatched(app);
  return `<button type="button" class="watch-toggle${on ? " is-on" : ""}" data-watch-toggle="${esc(keyOf(app))}" aria-pressed="${on}" title="${on ? "Remove from" : "Add to"} your watchlist" aria-label="${on ? "Remove" : "Add"} ${esc(app.name)} ${on ? "from" : "to"} your watchlist"></button>`;
}

/* An app's own square art for the watchlist's icon: the square cover or the icon
   when the list it came from carried them, else whatever picture it had. Lists differ —
   an organization's apps carry landscape art, which looks wrong cropped to a square. */
/* A function, not a module-level const: renderAll (which reaches here) can run during
   start-up, before a const this far down would exist. */
function squareLabels() {
  return ["Cover", "Icon", "Icon (VR)"];
}
function squareArt(app) {
  for (const label of squareLabels()) {
    const m = (app?.media ?? []).find((x) => x?.label === label && x.uri);
    if (m) return m.uri;
  }
  return app?.image ?? null;
}
/** The one icon an app row shows, wherever it is drawn: an icon fetched by ID this
    visit, else the square cover or launcher icon the list carried, else its image. */
function appArt(app) {
  return (app?.id != null && iconCache.get(String(app.id))) || squareArt(app) || null;
}

/** Which store to ask for an app's icon, from the platform its list gave. */
function hmdFor(app) {
  return app?.platform === "PC" ? "RIFT" : app?.platform === "ANDROID_3DOF" || app?.platform === "ANDROID" ? "PACIFIC" : "EUREKA";
}

/** An app row's art cell: the icon, or — with app art on and none in the list's
    reply — a blank slot that fillRowIcons fills from the store by ID. */
function rowArt(app, showArt) {
  if (!showArt) return "";
  const art = appArt(app);
  if (art) return `<img class="art" src="${esc(art)}" alt="" loading="lazy">`;
  return app?.id
    ? `<span class="art art-fill" data-iconid="${esc(String(app.id))}" data-hmd="${hmdFor(app)}" aria-hidden="true"></span>`
    : "";
}

/* Fill every blank art slot under `root` with the app's icon fetched by ID, a few at
   a time. Each id is asked once a visit; a found icon is cached (so redraws keep it),
   saved onto any watchlist/recent entry, and dropped into every slot for that app on
   the page — including ones a redraw made while the request was out. */
async function fillRowIcons(root) {
  if (!root || !loadSettings().images) return;
  const ids = new Map();
  for (const ph of root.querySelectorAll(".art-fill[data-iconid]")) {
    const id = ph.dataset.iconid;
    if (!iconTried.has(id) && !ids.has(id)) ids.set(id, ph.dataset.hmd || "EUREKA");
  }
  if (!ids.size) return;
  for (const id of ids.keys()) iconTried.add(id);
  await mapLimit([...ids], 4, async ([id, hmd]) => {
    const url = await appIcon(id, hmd);
    if (!url) return;
    iconCache.set(id, url);
    saveAppImage(id, url);
    for (const ph of document.querySelectorAll(`.art-fill[data-iconid="${CSS.escape(id)}"]`)) {
      const img = document.createElement("img");
      img.className = "art";
      img.alt = "";
      img.loading = "lazy";
      img.src = url;
      ph.replaceWith(img);
    }
  });
}

function hasSquareArt(app) {
  return (app?.media ?? []).some((x) => squareLabels().includes(x?.label) && x.uri);
}

/* Meta's image addresses are signed and expire, so a saved icon stops loading in
   time. Whenever a watched app turns up in a list with its square art (or the entry
   has none at all), the entry takes the fresh address. No requests: only what a list
   already carries. */
function refreshWatchArt(apps) {
  const list = readWatch();
  if (!list.length) return;
  const byId = new Map(list.map((w) => [w.id, w]));
  let changed = false;
  for (const app of apps) {
    const w = app?.id != null ? byId.get(String(app.id)) : null;
    if (!w) continue;
    const art = squareArt(app);
    if (art && art !== w.image && (hasSquareArt(app) || !w.image)) {
      w.image = art;
      changed = true;
    }
  }
  if (changed) {
    saveWatch(list);
    if (el.viewWatchlist && !el.viewWatchlist.hidden) renderWatch();
  }
}

function addWatch(app) {
  if (!app?.id) return;
  const list = readWatch();
  if (list.some((w) => w.id === String(app.id))) return;
  /* If this app has already been checked this session, seed from that so a
     fresh watch does not immediately claim an update. */
  const head = results.get(keyOf(app))?.latest;
  /* seen/latest track the build number (versionCode), not the version name —
     Meta ships new builds under the same name, so a name compare misses them.
     The matching name is kept (…Ver) only to show on the build cell. */
  list.push({
    id: String(app.id),
    name: app.name ?? String(app.id),
    slug: app.slug ?? null,
    platform: app.platform ?? null,
    image: squareArt(app),
    seen: head?.versionCode ?? null,
    seenVer: head?.version ?? null,
    seenAt: head?.releasedAt ?? null,
    latest: head?.versionCode ?? null,
    latestVer: head?.version ?? null,
    latestAt: head?.releasedAt ?? null,
    checkedAt: head ? Date.now() : 0,
    error: null,
  });
  saveWatch(list);
}

function removeWatch(id) {
  saveWatch(readWatch().filter((w) => w.id !== String(id)));
}

function toggleWatch(app) {
  if (isWatched(app)) removeWatch(app.id);
  else addWatch(app);
}

/** Set an entry's acknowledged build to the latest found, clearing its flag. */
function markWatchSeen(id) {
  const list = readWatch();
  const w = list.find((x) => x.id === String(id));
  if (!w) return;
  w.seen = w.latest;
  w.seenVer = w.latestVer;
  w.seenAt = w.latestAt;
  saveWatch(list);
}

/** How many watched apps currently have an unacknowledged new build. */
function watchUpdateCount() {
  return readWatch().filter(watchUpdated).length;
}

function updateWatchBadge() {
  if (!el.watchBadge) return;
  /* No badge if the whole screen is switched off in the setup guide. */
  if (loadSettings().sectionsOff.includes("watchlist")) {
    el.watchBadge.textContent = "";
    el.watchBadge.hidden = true;
    return;
  }
  const n = watchUpdateCount();
  el.watchBadge.textContent = n ? String(n) : "";
  el.watchBadge.hidden = n === 0;
}

/* Run an async job over a list a few at a time, instead of one after another:
   `limit` run at once, and as each finishes the next starts, so N requests take
   about N/limit round-trips rather than N. Results keep the input's order. Used
   wherever the site fires a batch of independent store requests (the watchlist
   sweep, a multi-headset OS check) so they do not queue up behind each other. */
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return out;
}

/* Check every watched app's live build. Reuses checkApp (check.js). Throttled
   unless forced; a few run at once (mapLimit) and results write back as each
   lands, so the screen fills in and a long watchlist is not a long wait. */
async function sweepWatch({ force = false } = {}) {
  const list = readWatch();
  if (!list.length || sweepWatch.busy) return;
  /* Watchlist switched off in the setup guide: do not fetch anything for it. */
  if (loadSettings().sectionsOff.includes("watchlist")) return;
  const last = Number(localStorage.getItem(WATCH_LAST_KEY) || 0);
  /* The gap between auto-checks is a Settings choice (watchThrottle); fall back
     to the built-in default if it is unset or unparseable. Check now forces. */
  const throttle = Number(loadSettings().watchThrottle);
  const gap = Number.isFinite(throttle) ? throttle : WATCH_THROTTLE;
  if (!force && Date.now() - last < gap) return;

  sweepWatch.busy = true;
  if (!el.viewWatchlist.hidden) renderWatch();
  try {
    /* Up to six at a time. Each app's write-back (readWatch → change → saveWatch)
       runs synchronously once its own check resolves, so the concurrent checks
       never clobber one another's save. */
    await mapLimit(list, 6, async (entry) => {
      try {
        const head = await checkApp({ id: entry.id, name: entry.name });
        const cur = readWatch();
        const w = cur.find((x) => x.id === entry.id);
        if (!w) return;
        /* The build known before this check, so a pop-up fires only on a build
           that genuinely appeared in this sweep — not every load that re-confirms
           an already-known new build. */
        const prevLatest = w.latest;
        w.latest = head?.versionCode ?? null;
        w.latestVer = head?.version ?? null;
        w.latestAt = head?.releasedAt ?? null;
        w.checkedAt = Date.now();
        w.error = null;
        /* Cache the check the way checkOne does, so an expanded row shows the
           same channels and builds the row reflects — not "Not checked yet". */
        if (head) {
          results.set(keyOf({ id: entry.id }), { state: "info", latest: head });
          if (head.builds) versionCache.set(entry.id, head.builds);
        }
        /* First successful check sets the baseline, so an app added without a
           prior check does not show as "updated" the instant it is first seen. */
        if (w.seen == null) {
          w.seen = w.latest;
          w.seenVer = w.latestVer;
          w.seenAt = w.latestAt;
        }
        saveWatch(cur);
        /* A new build appeared this sweep (the live build moved off what we last
           saw) and is not yet acknowledged — pop it up, if that is on. The
           baseline case above sets seen = latest, so watchUpdated is false there
           and a freshly added app never announces itself. */
        if (loadSettings().watchNotify && prevLatest !== w.latest && watchUpdated(w)) {
          notifyWatchUpdate(w, prevLatest);
        }
      } catch (err) {
        const cur = readWatch();
        const w = cur.find((x) => x.id === entry.id);
        if (w) {
          w.error = String(err?.message ?? err);
          w.checkedAt = Date.now();
          saveWatch(cur);
        }
      }
      updateWatchBadge();
      if (!el.viewWatchlist.hidden) renderWatch();
    });
    localStorage.setItem(WATCH_LAST_KEY, String(Date.now()));
  } finally {
    sweepWatch.busy = false;
    updateWatchBadge();
    if (!el.viewWatchlist.hidden) renderWatch();
  }
}
sweepWatch.busy = false;

/* ---------- home ----------
   A dashboard: the watchlist and recently viewed apps, then your account. Signed in,
   it asks the store about the account together, once per token — who you are (and
   your photo), when you were last in VR, and the worlds you have published; the
   library comes from the owned-apps setting.
   The missing-icon fill is the only other request it makes. */

/* Fetch the account card's profile and last-active presence for a token, both at
   once, then redraw the dashboard if it is still on screen. Once per token. */
async function loadHomeAccount(token) {
  homeAccount = { token, loading: true };
  const ok = (r) => (r.status === "fulfilled" ? r.value : null);
  const profileP = accountProfile();
  const storeP = extraOn("homeStore") ? storeAccount() : Promise.resolve(null);
  /* The worlds you have published need your id, so they follow the profile. */
  const worldsP = extraOn("homeWorlds") ? profileP.then((p) => (p?.id ? publishedWorlds(p.id) : null)) : Promise.resolve(null);
  const presenceP = extraOn("homePresence") ? recentPresence() : Promise.resolve(null);
  const [profile, presence, worlds, store] = await Promise.allSettled([profileP, presenceP, worldsP, storeP]);
  if (homeAccount.token !== token) return;
  homeAccount = {
    token,
    profile: ok(profile),
    presence: ok(presence),
    worlds: ok(worlds),
    store: ok(store),
    loading: false,
  };
  refreshHome();
}

/** Redraw the dashboard if it is the screen on show — for data that lands after it
    was drawn (the library the owned-apps setting loads, the account fetch). */
function refreshHome() {
  if (el.viewHome && !el.viewHome.hidden) renderHome();
}

/** "just now", "12 min ago", "3 h ago", "5 days ago", else the date — from epoch seconds. */
function agoText(sec) {
  const s = Math.max(0, Date.now() / 1000 - Number(sec));
  if (s < 90) return "just now";
  const m = s / 60;
  if (m < 60) return `${Math.round(m)} min ago`;
  const h = m / 60;
  if (h < 24) return `${Math.round(h)} h ago`;
  const d = h / 24;
  if (d < 30) return `${Math.round(d)} day${Math.round(d) === 1 ? "" : "s"} ago`;
  return new Date(Number(sec) * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

/** An app's small icon for a dashboard line: its stored art when it has any (with
    the letter tile ready as a fallback, since the address can expire), else the
    letter tile — which a missing-icon fetch (fillMissingIcons) later fills in. */
function homeAppIcon(name, image) {
  const letter = esc((name || "?").trim().charAt(0).toUpperCase());
  return image
    ? `<img class="home-ic" src="${esc(image)}" alt="" loading="lazy" data-letter="${letter}">`
    : `<span class="home-ic home-ic--ph" aria-hidden="true">${letter}</span>`;
}

function renderHome() {
  if (!el.homeBody) return;
  const s = loadSettings();
  const t = (s.token || "").trim();
  /* A personal token has no "|"; the built-in public one (OC|…|) does. */
  const signed = Boolean(t) && !t.includes("|");
  const acToken = (s.acToken || "").trim();

  const watch = readWatch();
  const updatedCount = watch.filter(watchUpdated).length;
  /* Apps with a new build first, then the rest; display order only. */
  const wl = [...watch].sort((a, b) => (watchUpdated(b) ? 1 : 0) - (watchUpdated(a) ? 1 : 0));
  const appLine = (id, name, image, right) =>
    `<a class="home-appline" href="/apps/${esc(String(id))}" data-appid="${esc(String(id))}">${homeAppIcon(name, iconCache.get(String(id)) || image)}<span class="home-appnm">${esc(name)}</span>${right || ""}</a>`;
  const wlRows = wl.slice(0, 6).map((w) => {
    const right = watchUpdated(w)
      ? `<span class="home-tag is-new">New${w.latestVer ? ` · v${esc(w.latestVer)}` : ""}</span>`
      : w.error
        ? `<span class="home-tag is-bad">check failed</span>`
        : w.latest == null
          ? `<span class="home-tag">not checked</span>`
          : `<span class="home-tag">up to date</span>`;
    return appLine(w.id, w.name, w.image, right);
  }).join("");

  /* Recently viewed leaves out what the Watchlist panel already lists, so no app
     appears twice on the one screen. */
  const watchedIds = new Set(watch.map((w) => String(w.id)));
  const recent = readRecent().filter((r) => !watchedIds.has(String(r.id)));
  const recentRows = recent.slice(0, 6).map((r) => appLine(r.id, r.name, r.image, "")).join("");

  /* The account bar: who the token belongs to, when it was last in VR and on which
     headsets (one cached fetch per token, started here when signed in), then what
     this browser already knows — the library, the saved tokens, how requests go out.
     Each fact appears once on the dashboard: the watchlist's count lives in its own
     panel, and Settings is linked once, at the end of the bar. */
  /* Keyed on everything that changes what is asked: both sign-ins, images and the
     extras — so saving the Meta token or switching an extra shows at once. */
  const acctKey = [t, (s.frlToken || "").trim(), s.images, s.extrasOff.join(",")].join("\n");
  if (signed && homeAccount.token !== acctKey && !homeAccount.loading) loadHomeAccount(acctKey);
  const acct = signed && homeAccount.token === acctKey ? homeAccount : null;
  const prof = acct?.profile;
  const relayHow = extensionRelayOn()
    ? "Browser extension"
    : (s.relay || "").trim()
      ? "Your own relay"
      : "Built-in relay";
  const repoCount = Object.keys(readRepos()).length;
  const link = (path, view, text) => `<a href="${path}" data-view="${view}">${esc(text)}</a>`;

  /* The library. With the owned-apps setting on it loads by itself, so until it
     lands this says so rather than offering a load that has already started. */
  const owned = [...ownedAcross.values()];
  const pcOwned = owned.filter((a) => a.platform === "PC").length;
  const library = owned.length
    ? `${owned.length - pcOwned} Quest${pcOwned ? ` · ${pcOwned} PC` : ""}${
        ownedLoading.has("pc") ? '<span class="home-stat-note">PC library still loading…</span>' : ""
      }`
    : ownedLoading.size || (s.autoOwned && !mineAsked)
      ? "Loading…"
      : mineNote
        ? link("/mine", "mine", "Couldn't load — try again")
        : mineAsked
          ? "Nothing owned"
          : link("/mine", "mine", "Load your library");

  /* The worlds you have published — left off when there are none. */
  const worldCount = acct?.worlds?.worlds?.length ?? 0;
  const worldsText = worldCount ? `${worldCount}${acct.worlds.cursor ? "+" : ""} published` : null;

  /* Presence: whether you are in VR now or when you last were — the rest of what the
     presence reply says gets rows of its own under Activity (presenceRows). */
  const pres = acct?.presence;
  const lastActive = acct?.loading
    ? "…"
    : !pres
      ? "—"
      : pres.current
        ? "In VR now"
        : pres.lastActive
          ? agoText(pres.lastActive)
          : "—";

  /* Which sign-ins are saved — the account one is what downloads need. */
  const saved = [
    ["Access", signed],
    ["Account", Boolean(acToken)],
    ["Meta", Boolean((s.frlToken || "").trim())],
    ["Updater", Boolean((s.upToken || "").trim())],
  ].filter(([, on]) => on).map(([k]) => k);
  const tokens = `${saved.join(" · ") || "None"}${signed && !acToken ? '<span class="home-stat-note">No downloads without the account token</span>' : ""}`;

  /* The account's own details, as the store gave them — each only when it did. */
  const det = prof?.details ?? {};
  const fmtDate = (v) => {
    const n = Number(v);
    const d = Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date(String(v));
    return Number.isNaN(d.getTime())
      ? String(v)
      : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  };
  const shout = (v) => String(v).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  const yesNo = (v) => (v ? "Yes" : "No");
  /* An audience setting: a short label for the ones the headset words as a sentence,
     and the name of the option it is set to ("Online", "Appear offline"). */
  const privacyRow = (st) => {
    if (st.key === "BIDIRECTIONAL_FOLLOWER_JOINABILITY")
      return ["Who can join you uninvited", st.value === "ON" ? "Followers you follow back" : st.value === "OFF" ? "Any follower" : "—"];
    const label = { OC_VR_PRIVATE_PROFILE: "Private profile", ACTIVE_STATUS: "Active status" }[st.key] ?? st.name;
    return [label, esc(st.valueName || (st.value ? shout(st.value) : "—"))];
  };

  /* A fact's label and value from its own field name, for the presence rows. */
  const factLabel = (k) => {
    const s = k
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
      .trim()
      .toLowerCase()
      .replace(/^(is|has|viewer) /, "");
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const factValue = (k, v) =>
    typeof v === "boolean"
      ? v ? "Yes" : "No"
      : typeof v === "number" && v > 1e9 && v < 4e9 && /time|date|since|created|joined|_at$|At$/.test(k)
        ? fmtDate(v)
        : /^[A-Z][A-Z0-9_]+$/.test(String(v))
          ? shout(v)
          : String(v);
  /* The account, from the headset's own account queries — each row only when the
     store answered it. The privacy settings come as the store names them. */
  const details = signed
    ? [
        det.age != null ? ["Age on account", `${det.age}`] : null,
        det.salsa != null ? ["Salsa", yesNo(det.salsa)] : null,
        det.developer != null ? ["Developer account", yesNo(det.developer)] : null,
        det.facebookLinked != null ? ["Facebook linked", yesNo(det.facebookLinked)] : null,
        det.violations != null
          ? ["Profile standing", det.violations ? `${det.violations} violation${det.violations === 1 ? "" : "s"}` : "No violations"]
          : null,
        ...(det.privacy ?? []).map(privacyRow),
        det.activeStatus ? ["Active status", esc(shout(det.activeStatus))] : null,
        det.horizonPlus != null ? ["Horizon+", det.horizonPlus ? "Subscribed" : "Not subscribed"] : null,
        acct?.store?.credit ? ["Store credit", esc(acct.store.credit)] : null,
        acct?.store?.subscriptions
          ? [
              "Subscriptions",
              acct.store.subscriptions.length
                ? acct.store.subscriptions
                    .map(
                      (x) =>
                        `${esc([x.app, x.name].filter(Boolean).join(" — "))}${x.active ? "" : " (ended)"}${
                          x.next ? `<span class="home-stat-note">${esc(x.next)}</span>` : ""
                        }`
                    )
                    .join("")
                : "None",
            ]
          : null,
        acct?.store?.pinSet != null ? ["Store PIN", acct.store.pinSet ? "Set" : "Not set"] : null,
        acct?.store?.contentFilter ? ["Store content filter", esc(shout(acct.store.contentFilter))] : null,
        det.voiceChannel
          ? [
              "Who can talk to you",
              esc(shout(String(det.voiceChannel).replace(/^VOICE_CHANNEL_/, ""))) +
                (det.voiceParental ? '<span class="home-stat-note">Set by a parent</span>' : ""),
            ]
          : null,
        det.communities && (det.communities.adult != null || det.communities.minor != null)
          ? [
              "Can create communities",
              esc(
                [det.communities.adult ? "Adults only" : null, det.communities.minor ? "Open to teens" : null]
                  .filter(Boolean)
                  .join(" · ") || "No"
              ),
            ]
          : null,
        /* Only for a supervised (Salsa) account: on any other it is a default that means nothing. */
        det.salsa && det.supervisionNotifications != null ? ["Supervision notifications", yesNo(det.supervisionNotifications)] : null,
      ].filter(Boolean)
    : [];
  /* Everything else presence says, one row each: the app, the destination in it,
     lobby or match, the party, then any other fact the reply carried. */
  const humanize = (v) =>
    String(v)
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/[_-]+/g, " ")
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase());
  const presenceRows = pres
    ? [
        pres.app ? [pres.current ? "Playing" : "Last in", esc(pres.app)] : null,
        pres.destinationName || pres.destination
          ? ["Destination", esc(pres.destinationName || humanize(pres.destination))]
          : null,
        pres.lobby || pres.match
          ? ["Session", [pres.lobby ? "In a lobby" : null, pres.match ? "In a match" : null].filter(Boolean).join(" · ")]
          : null,
        pres.party ? ["Party", `${pres.party} ${pres.party === 1 ? "person" : "people"}`] : null,
        ...Object.entries(pres.facts ?? {}).map(([k, v]) => [factLabel(k), esc(factValue(k, v))]),
      ].filter(Boolean)
    : [];
  const activity = signed
    ? [
        extraOn("homePresence") ? ["Last active", lastActive] : null,
        ...presenceRows,
        ["Library", library],
        worldsText ? ["Worlds you made", worldsText] : null,
      ].filter(Boolean)
    : [];
  const browser = [
    signed ? ["Saved tokens", tokens] : null,
    ["Requests via", esc(relayHow)],
    repoCount ? ["GitHub sources", `${repoCount} linked`] : null,
  ].filter(Boolean);
  const group = (title, rows) =>
    rows.length
      ? `<div class="home-group"><h4>${esc(title)}</h4><dl class="home-stats">${rows
          .map(([k, v]) => `<div class="home-stat"><dt>${esc(k)}</dt><dd>${v}</dd></div>`)
          .join("")}</dl></div>`
      : "";
  /* No details at all: say why, in the store's own words, rather than leaving the
     set out silently — so a refusal is visible, not mistaken for a missing feature. */
  const detailsBlock = details.length
    ? group("Account details", details)
    : signed && !acct?.loading && prof?.detailsError
      ? `<div class="home-group"><h4>Account details</h4><p class="home-empty">The store wouldn't give your account details: ${esc(prof.detailsError)}${
          (s.frlToken || "").trim() ? "" : " — saving your Meta token (Settings → Sign in with Meta) may help."
        }</p></div>`
      : "";
  const groups = detailsBlock + group("Activity", activity) + group("This browser", browser);

  /* Who: profile photo, name, then @alias, and the email and ID — each hidden behind
     a "Show" until pressed, since this is a screen people share. */
  const meName = prof?.name || prof?.alias || (acct?.loading ? "Loading your account…" : "Signed in");
  const meInitial = esc((prof?.name || prof?.alias || "?").trim().charAt(0).toUpperCase());
  const reveal = (key, value, label, cls = "") =>
    value
      ? homeShown.has(key)
        ? `<span class="${cls}">${esc(value)}</span>`
        : `<button type="button" class="home-reveal" data-home-reveal="${key}">${esc(label)}</button>`
      : null;
  /* Each its own item, spaced by the row's gap rather than " · ", so a wrap never
     leaves a dot hanging at the end of a line. */
  const meSub = [
    prof?.alias && prof.alias !== prof.name ? `<span>@${esc(prof.alias)}</span>` : null,
    reveal("email", prof?.email, "Show email"),
    reveal("id", prof?.id, "Show account ID", "mono"),
  ].filter(Boolean).join("");
  const mePic = prof?.photo
    ? `<img class="home-me-pic" src="${esc(prof.photo)}" alt="" data-letter="${meInitial}">`
    : `<span class="home-me-pic home-me-pic--ph" aria-hidden="true">${meInitial}</span>`;
  /* The profile's background picture is square: shown whole, with the photo over its
     corner, as the headset puts a profile in front of its background. */
  const bgUri = prof?.background?.uri && s.images ? prof.background.uri : null;
  const me = signed
    ? `<div class="home-me${bgUri ? " home-me--bg" : ""}">
        ${bgUri
          ? `<div class="home-me-media"><img class="home-me-bg" src="${esc(bgUri)}" alt="Your profile background" loading="lazy">${mePic}</div>`
          : mePic}
        <div class="home-me-text">
          <div class="home-me-name">${esc(meName)}</div>
          ${meSub ? `<div class="home-me-alias">${meSub}</div>` : ""}
        </div>
      </div>`
    : `<div class="home-me">
        <span class="home-me-pic home-me-pic--ph" aria-hidden="true">?</span>
        <div class="home-me-text">
          <div class="home-me-name">Not signed in</div>
          <div class="home-me-alias">Sign in to see your account details and library.</div>
        </div>
      </div>`;

  el.homeBody.innerHTML = `
    <div class="home-dash">
      <section class="home-panel">
        <div class="home-ph"><h3>Watchlist</h3>${watch.length ? `<a class="home-more" href="/watchlist" data-view="watchlist">${watch.length} watched${updatedCount ? ` · ${updatedCount} new` : ""}</a>` : ""}</div>
        ${watch.length
          ? `<div class="home-list">${wlRows}</div>${wl.length > 6 ? `<a class="home-more home-more--foot" href="/watchlist" data-view="watchlist">and ${wl.length - 6} more</a>` : ""}`
          : `<p class="home-empty">No apps watched yet. Open an app and press Watch to track its builds here.</p>`}
      </section>

      <section class="home-panel">
        <div class="home-ph"><h3>Recently viewed</h3></div>
        ${recent.length
          ? `<div class="home-list">${recentRows}</div>`
          : `<p class="home-empty">${watch.length ? "Apps you open that aren't on your watchlist show up here." : "Apps you open show up here, so you can jump back to them."}</p>`}
      </section>
    </div>

    <section class="home-acct" aria-label="Your account">
      <div class="home-ph">
        <h3>Your account</h3>
        ${signed
          ? `<a class="home-more" href="/settings" data-view="settings">Settings</a>`
          : `<a class="home-btn home-btn--sm" href="/settings" data-view="settings">Sign in</a>`}
      </div>
      ${me}
      ${groups}
    </section>`;

  /* A cover whose address has expired goes, rather than leaving an empty strip. */
  el.homeBody.querySelector(".home-me-bg")?.addEventListener("error", (e) => {
    e.target.closest(".home-me")?.classList.remove("home-me--bg");
    e.target.remove();
  });
  /* The email and ID show only when asked for, then stay for the visit. */
  for (const b of el.homeBody.querySelectorAll("[data-home-reveal]")) {
    b.addEventListener("click", () => {
      homeShown.add(b.dataset.homeReveal);
      renderHome();
    });
  }

  /* A profile photo that will not load falls back to the initial. */
  const pic = el.homeBody.querySelector("img.home-me-pic");
  if (pic) {
    pic.addEventListener("error", () => {
      const ph = document.createElement("span");
      ph.className = "home-me-pic home-me-pic--ph";
      ph.setAttribute("aria-hidden", "true");
      ph.textContent = pic.dataset.letter || "?";
      pic.replaceWith(ph);
    }, { once: true });
  }

  /* Any expired app-icon address falls back to its letter tile. */
  for (const img of el.homeBody.querySelectorAll("img.home-ic")) {
    const fallBack = () => {
      const ph = document.createElement("span");
      ph.className = "home-ic home-ic--ph";
      ph.setAttribute("aria-hidden", "true");
      ph.textContent = img.dataset.letter || "?";
      img.replaceWith(ph);
    };
    if (img.complete && !img.naturalWidth) fallBack();
    else img.addEventListener("error", fallBack, { once: true });
  }

  /* An app that kept no icon has its one fetched from the store and filled in —
     the one place home asks the store for anything, and only for the few shown. */
  fillMissingIcons([...el.homeBody.querySelectorAll(".home-appline")].map((a) => ({
    id: a.dataset.appid,
    name: a.querySelector(".home-appnm")?.textContent || "",
    ph: a.querySelector(".home-ic--ph"),
  })));
}

/* Save a fetched icon onto any watchlist or recent entry for this app that had
   none, so it persists and is not fetched again. */
function saveAppImage(id, image) {
  try {
    const sid = String(id);
    const w = readWatch();
    let changed = false;
    for (const e of w) if (e.id === sid && !e.image) { e.image = image; changed = true; }
    if (changed) saveWatch(w);
    const r = readRecent();
    let changed2 = false;
    for (const e of r) if (e.id === sid && !e.image) { e.image = image; changed2 = true; }
    if (changed2) localStorage.setItem(RECENT_KEY, JSON.stringify(r));
  } catch {}
}

/** An app's store icon. The square launcher icon by ID first (appIcon — the right
    art), then a name search matched on id as a fallback. Null when the store is not
    reachable or has none. */
async function fetchAppIcon(id, name) {
  const byId = await appIcon(id);
  if (byId) return byId;
  try {
    const hits = await searchStore(String(name), { limit: 20 });
    return hits.find((r) => String(r.id) === String(id))?.image ?? null;
  } catch {
    return null;
  }
}

/* Fill in the icons that are missing from a set of rendered app rows: fetch each
   one a few at a time, save it (so it persists and other screens get it), and swap
   that row's letter tile for the real icon. Used by the watchlist and the home
   dashboard. `items` is {id, name, ph} per row, ph being its letter-tile element. */
async function fillMissingIcons(items) {
  const need = (items || []).filter((x) => x && x.id && x.name && x.ph && x.ph.isConnected && !iconTried.has(x.id));
  if (!need.length) return;
  for (const x of need) iconTried.add(x.id);
  await mapLimit(need, 4, async (x) => {
    const image = await fetchAppIcon(x.id, x.name);
    if (!image) return;
    iconCache.set(String(x.id), image);
    saveAppImage(x.id, image);
    if (!x.ph.isConnected) return;
    const base = [...x.ph.classList].filter((c) => !c.endsWith("--ph")).join(" ") || "home-ic";
    const img = document.createElement("img");
    img.className = base;
    img.loading = "lazy";
    img.alt = "";
    img.dataset.letter = x.ph.textContent || "?";
    img.src = image;
    /* If even the fresh address will not load, put the letter tile back. */
    img.addEventListener("error", () => { if (img.isConnected) img.replaceWith(x.ph); }, { once: true });
    x.ph.replaceWith(img);
  });
}

function renderWatch() {
  if (!el.watchRows) return;
  const list = readWatch();
  const busy = sweepWatch.busy;
  /* Keep any open drop-down's live node across the rebuild, so a background
     check (or Mark seen) doesn't collapse a panel the reader has open. */
  const livePanels = new Map();
  for (const d of el.watchRows.querySelectorAll(":scope > tr.detail")) {
    const id = d.previousElementSibling?.dataset.id;
    if (id) livePanels.set(id, d);
  }

  /* The app's own icon, always — it is how a watched app is recognised at a glance.
     The letter tile stands in only when there is no icon or it will not load. */
  const letter = (w) => esc((w.name || "?").trim().charAt(0).toUpperCase());
  const icon = (w) =>
    iconCache.get(w.id) || w.image
      ? `<img class="wl-ic" src="${esc(iconCache.get(w.id) || w.image)}" alt="" loading="lazy" data-letter="${letter(w)}">`
      : `<span class="wl-ic wl-ic--ph" aria-hidden="true">${letter(w)}</span>`;
  /* A build cell: the version (monospace) over its release date (muted). */
  const buildCell = (ver, date, cls = "") =>
    ver == null && date == null
      ? `<span class="wl-dash">—</span>`
      : `<span class="wl-b ${cls}"><span class="wl-bv mono">${ver ? `v${esc(ver)}` : "—"}</span><span class="wl-bd">${date ? esc(date) : ""}</span></span>`;

  /* Apps with a new build float to the top, so what needs attention is seen
     first; everything else keeps its order. Display-only — the stored list is
     left untouched. (Array.sort is stable, so the groups keep their order.) */
  const ordered = [...list].sort(
    (a, b) => (watchUpdated(b) ? 1 : 0) - (watchUpdated(a) ? 1 : 0)
  );

  el.watchRows.innerHTML = ordered
    .map((w) => {
      const up = watchUpdated(w);
      /* The New build column: green with the new version + date once an update
         lands; red "Not updated since <date>" the rest of the time, naming the
         release date of the build it is still sitting on. A failed check and a
         never-checked app are their own states. */
      const newCell = up
        ? buildCell(w.latestVer, w.latestAt, "wl-new")
        : w.error
          ? `<span class="wl-fail">Couldn't check</span>`
          : w.latest == null
            ? `<span class="wl-dash">Not checked yet</span>`
            : `<span class="wl-stale">Not updated${w.seenAt ? ` since <span class="wl-ver">${esc(w.seenAt)}</span>` : ""}</span>`;
      return `<tr class="watch-row${up ? " is-updated" : ""}" data-id="${esc(w.id)}" tabindex="0" aria-expanded="false">
        <td class="wl-app"><span class="wl-appwrap">${icon(w)}<span class="wl-nm">${esc(w.name)}</span></span></td>
        <td>${buildCell(w.seenVer, w.seenAt)}</td>
        <td>${newCell}</td>
        <td class="wl-act">
          ${up ? `<button type="button" class="linkbtn" data-watch-seen="${esc(w.id)}">Mark seen</button>` : ""}
          <button type="button" class="wl-rm" data-watch-remove="${esc(w.id)}" title="Remove ${esc(w.name)} from your watchlist" aria-label="Remove ${esc(w.name)} from your watchlist">×</button>
        </td>
      </tr>`;
    })
    .join("");

  /* An icon whose address has expired (or never loaded) becomes the letter tile. */
  for (const img of el.watchRows.querySelectorAll("img.wl-ic")) {
    const fallBack = () => {
      const ph = document.createElement("span");
      ph.className = "wl-ic wl-ic--ph";
      ph.setAttribute("aria-hidden", "true");
      ph.textContent = img.dataset.letter || "?";
      img.replaceWith(ph);
    };
    if (img.complete && !img.naturalWidth) fallBack();
    else img.addEventListener("error", fallBack, { once: true });
  }

  /* A watched app that kept no icon has its one fetched from the store and filled
     in (and saved), so the list shows real icons rather than letter tiles. */
  fillMissingIcons([...el.watchRows.querySelectorAll("tr.watch-row")].map((tr) => ({
    id: tr.dataset.id,
    name: tr.querySelector(".wl-nm")?.textContent || "",
    ph: tr.querySelector(".wl-ic--ph"),
  })));

  /* Re-insert any drop-down that was open before this redraw (reuse the live
     node where we kept it, else rebuild from the stored entry). */
  for (const tr of el.watchRows.querySelectorAll("tr.watch-row")) {
    const w = list.find((x) => x.id === tr.dataset.id);
    if (w && open.has("watchlist:" + w.id)) {
      tr.after(livePanels.get(w.id) ?? detailRow(appFromWatch(w), 4, "watchlist"));
      tr.setAttribute("aria-expanded", "true");
    }
  }

  el.watchEmpty.hidden = list.length > 0;
  el.watchEmpty.textContent = "Nothing on your watchlist yet. Open any app and press Watch to track its builds.";

  const updates = watchUpdateCount();
  el.watchCount.textContent = busy
    ? "Checking your watchlist…"
    : !list.length
      ? ""
      : `${list.length} app${list.length === 1 ? "" : "s"} watched` +
        (updates ? ` — ${updates} with a new build` : "");
  el.watchCount.classList.toggle("has-updates", !busy && updates > 0);
  el.watchCheck.disabled = busy || !list.length;
  el.watchMarkAll.disabled = busy || updates === 0;
}

/** Open or close the app drop-down under a watch row — the same panel the main
    app list expands (detailRow → appPanel), spanning the table's 4 columns. The
    open state lives in the shared `open` set (scope "watchlist") so a panel
    survives a re-render. A plain string key, not openKey(), because renderWatch
    can run during module setup before openKey's const is initialised (TDZ). */
function toggleWatchDetail(row) {
  const w = readWatch().find((x) => x.id === row.dataset.id);
  if (!w) return;
  const key = "watchlist:" + w.id;
  const next = row.nextElementSibling;
  if (next?.classList.contains("detail")) {
    open.delete(key);
    next.remove();
    row.setAttribute("aria-expanded", "false");
  } else {
    open.add(key);
    row.after(detailRow(appFromWatch(w), 4, "watchlist"));
    row.setAttribute("aria-expanded", "true");
  }
}

function initWatch() {
  el.watchCheck?.addEventListener("click", () => sweepWatch({ force: true }));
  el.watchMarkAll?.addEventListener("click", () => {
    for (const w of readWatch()) markWatchSeen(w.id);
    updateWatchBadge();
    renderWatch();
  });
  el.watchRows?.addEventListener("click", (e) => {
    const seen = e.target.closest("[data-watch-seen]");
    if (seen) {
      markWatchSeen(seen.dataset.watchSeen);
      updateWatchBadge();
      renderWatch();
      return;
    }
    const rm = e.target.closest("[data-watch-remove]");
    if (rm) {
      removeWatch(rm.dataset.watchRemove);
      updateWatchBadge();
      renderWatch();
      return;
    }
    /* Anywhere else on the row toggles its drop-down — the shared app panel. */
    const row = e.target.closest("tr.watch-row");
    if (row) toggleWatchDetail(row);
  });
  el.watchRows?.addEventListener("keydown", (e) => {
    const row = e.target.closest?.("tr.watch-row");
    if (row && e.target === row && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      toggleWatchDetail(row);
    }
  });

  updateWatchBadge();
  /* The first applyView() renders during setup; if the reader deep-linked into
     the Watchlist, re-render it once setup is done so it shows the stored list
     (deferred, like openDowngrade). */
  setTimeout(() => {
    if (!el.viewWatchlist.hidden) renderWatch();
  }, 0);
  /* Check on open, throttled — also deferred past module setup. The toggle for
     this lives in Settings ("Check the watchlist when the site opens"). */
  if (loadSettings().watchAuto) {
    setTimeout(() => sweepWatch(), 0);
  }
}

/* ---------- setup guide ----------
   A first-run (and re-openable) wizard for choosing what MetaDB shows and
   fetches: top-level screens, the per-app panels, and the data toggles that
   otherwise live in Settings. Everything off is both hidden and never
   requested, enforced by sectionsOff (applyView/applyFeatureVisibility),
   panelsOff (detailRow) and the existing per-setting gates for the data bits. */
const SETUP_PANELS = [
  ["reviews", "Reviews"],
  ["posts", "Posts"],
  ["addons", "Add-ons"],
  ["achievements", "Achievements"],
  ["leaderboards", "Leaderboards"],
  ["cloud", "Cloud"],
];
/* Extra lookups: requests sent alongside a screen, each switchable (extrasOff in
   check.js, read with extraOn). Off means never asked for. */
const SETUP_EXTRAS = [
  ["homeSettings", "Dashboard: voice and community settings"],
  ["homeHplus", "Dashboard: Horizon+ status"],
  ["homeStore", "Dashboard: store credit, subscriptions and store PIN"],
  ["homePresence", "Dashboard: last active and what you are doing"],
  ["homeWorlds", "Dashboard: worlds you made"],
  ["homeBackground", "Dashboard: your profile's background picture"],
  ["fullFollows", "People: complete follower lists (two more requests)"],
  ["metTimes", "People: when you last met someone"],
  ["personCounts", "People: follower counts on a profile"],
  ["personPhotos", "People: photos for everyone the list has none for (one more request)"],
  ["traits", "Apps: store traits (gameplay, art style…)"],
  ["destinations", "Apps: destinations inside the app"],
  ["related", "Apps: more like this"],
  ["bundles", "Apps: bundles it is included in"],
  ["worldExtras", "Worlds: genres, rating and similar worlds"],
  ["submissions", "Apps: open a revision for its build, listing and what changed"],
];
/* Existing settings keys, surfaced in the guide. They stay booleans in the
   settings schema, so the guide writes them straight through saveSettings. */
const SETUP_DATA = [
  ["images", "App art in search results"],
  ["store", "“Open in store” links"],
  ["details", "“Latest Binary Info” button"],
  ["devDownloads", "Developer (non-channel) builds"],
  ["obb", "Fetch OBB files for builds that need them"],
  ["autoOwned", "Fetch your Quest and PC libraries on load to mark owned apps"],
  ["autoDlc", "Fetch your DLC automatically"],
  ["autoPlaytime", "Fetch your playtime automatically"],
  ["autoBackups", "Fetch your cloud backups automatically"],
];

const setupCheckbox = (kind, name, label, checked) =>
  `<label class="check"><input type="checkbox" data-kind="${kind}" data-feat="${esc(name)}"${checked ? " checked" : ""}> ${esc(label)}</label>`;

/** Fill the three lists from the current settings. */
function buildSetup() {
  const opts = loadSettings();
  const secOff = new Set(opts.sectionsOff);
  const panOff = new Set(opts.panelsOff);

  el.setupSections.innerHTML = screenList()
    .map(([v, label]) => setupCheckbox("section", v, label, !secOff.has(v)))
    .join("");

  el.setupPanels.innerHTML = SETUP_PANELS.map(([name, label]) => setupCheckbox("panel", name, label, !panOff.has(name))).join("");

  el.setupData.innerHTML = SETUP_DATA.map(([name, label]) => setupCheckbox("data", name, label, Boolean(opts[name]))).join("");

  const extOff = new Set(opts.extrasOff);
  if (el.setupExtras)
    el.setupExtras.innerHTML = SETUP_EXTRAS.map(([name, label]) => setupCheckbox("extra", name, label, !extOff.has(name))).join("");
}

function openSetup() {
  buildSetup();
  el.setupOverlay.hidden = false;
  document.documentElement.classList.add("setup-open");
  el.setupSave?.focus();
}

function closeSetup() {
  el.setupOverlay.hidden = true;
  document.documentElement.classList.remove("setup-open");
}

function saveSetup() {
  const sectionsOff = [];
  const panelsOff = [];
  const extrasOff = [];
  const dataPatch = {};
  for (const input of el.setupOverlay.querySelectorAll("input[data-feat]")) {
    const { kind, feat } = input.dataset;
    if (kind === "section") {
      if (!input.checked) sectionsOff.push(feat);
    } else if (kind === "panel") {
      if (!input.checked) panelsOff.push(feat);
    } else if (kind === "extra") {
      if (!input.checked) extrasOff.push(feat);
    } else if (kind === "data") {
      dataPatch[feat] = input.checked;
    }
  }
  saveSettings({ ...dataPatch, sectionsOff, panelsOff, extrasOff, setupDone: true });

  /* Keep the Settings page's own copies of the data toggles in step, since it
     was wired once at load and would otherwise show stale values. */
  for (const [name] of SETUP_DATA) {
    const node = document.getElementById(name);
    if (node) node.checked = dataPatch[name];
  }

  closeSetup();
  applyFeatureVisibility();
  applyColumns();
  updateWatchBadge();
  renderAll();
  applyView();
}

function initSetup() {
  el.openSetup?.addEventListener("click", openSetup);
  el.setupSave?.addEventListener("click", saveSetup);
  el.setupAll?.addEventListener("click", () => {
    for (const input of el.setupOverlay.querySelectorAll("input[data-feat]")) input.checked = true;
  });
  /* Escape on the open guide does the same as Save and continue — it keeps the
     current ticks rather than discarding them, since every box already reflects
     a real setting. */
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && el.setupOverlay && !el.setupOverlay.hidden) {
      e.preventDefault();
      saveSetup();
    }
  });
  /* Show it unprompted the first time, once setup has not yet been done.
     Deferred past module setup like the other first-run screens. */
  if (!loadSettings().setupDone) setTimeout(openSetup, 0);
}

/** Ask GitHub for a repo's releases, once a visit; Refresh asks again. */
async function ghLoad(repo, again = false) {
  const had = dgState.releases.get(repo);
  if (had?.loading || (had?.items && !again)) return;
  dgState.releases.set(repo, { loading: true });
  dgRender();
  try {
    dgState.releases.set(repo, { items: await githubReleases(repo) });
  } catch (err) {
    dgState.releases.set(repo, { error: err.message });
  }
  dgRender();
}

/** A repo-only entry whose APK named its package: from now on it is that app's repo. */
function ghLearned(app, pkg) {
  const repos = readRepos();
  const entry = repos[app.key];
  if (!entry || app.key === pkg) return;
  delete repos[app.key];
  repos[pkg] = entry;
  saveRepos(repos);
  if (dgState.selected === app.key) dgState.selected = pkg;
}

/** v1.2.3 against 1.2.10, number by number; null when either has no numbers. */
function verCmp(a, b) {
  const nums = (v) => String(v ?? "").split(/[^0-9]+/).filter(Boolean).map(Number);
  const x = nums(a), y = nums(b);
  if (!x.length || !y.length) return null;
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  }
  return 0;
}
const sameVersion = (tag, installed) =>
  installed != null && String(tag).replace(/^v/i, "").toLowerCase() === String(installed).replace(/^v/i, "").toLowerCase();

/** Download a release's APK: install it (Install / Update / Downgrade) or only keep it. */
function ghInstall(app, assetId, button, { save = false } = {}) {
  const repo = repoOf(app);
  const found = (dgState.releases.get(repo)?.items ?? [])
    .flatMap((r) => r.assets.map((a) => ({ r, a })))
    .find(({ a }) => a.id === assetId);
  if (!found) return;
  const key = `${save ? "save" : "install"}:gh:${assetId}`;
  if (jobPressed(key)) return;
  appJob(key, {
    app,
    button,
    from: app.installedVersionCode != null ? { version: app.installedVersion, code: app.installedVersionCode } : null,
  });
  const job = {
    id: key,
    apk: found.a.url,
    obb: null,
    binaryId: `gh:${assetId}`,
    appId: "",
    name: app.repoOnly && !app.packageName ? repo.split("/")[1] : app.name,
    version: found.r.tag,
    source: "github",
    repo,
  };
  /* The app checks the APK is the app it is linked to (1.3 and later). */
  if (app.packageName) job.packageName = app.packageName;
  if (save) window.MetaDBApp.save(JSON.stringify(job));
  else window.MetaDBApp.install(JSON.stringify(job));
}

/** The GitHub part of an unknown-source app's panel: a box for a repo, or its releases. */
function dgGithubSection(app) {
  const repo = repoOf(app);
  if (!repo) {
    return `<h3 class="dg-group">Versions from GitHub</h3>
      <form class="dg-gh-form" data-gh-form>
        <input type="text" name="repo" placeholder="owner/repo, or a github.com link" aria-label="GitHub repo" autocomplete="off" spellcheck="false">
        <button type="submit">Get versions</button>
      </form>
      <p class="hint" data-gh-note>Lists every release of the app's GitHub repo that has an APK, to install, update or go back to any of them.</p>`;
  }
  const st = dgState.releases.get(repo);
  const head = `<h3 class="dg-group">Versions from GitHub</h3>
    <div class="dg-gh-head"><a href="https://github.com/${esc(repo)}/releases" target="_blank" rel="noopener">${esc(repo)}</a>
      <button type="button" class="ptc-btn" data-gh-refresh>Refresh</button>
      <button type="button" class="ptc-btn" data-gh-unlink>Unlink</button></div>`;
  if (!st || st.loading) return `${head}<p class="dg-empty">Asking GitHub for its releases…</p>`;
  if (st.error) return `${head}<p class="dg-empty warn">${esc(st.error)}</p>`;
  if (!st.items.length) return `${head}<p class="dg-empty">No release of ${esc(repo)} has an APK attached.</p>`;

  const have = app.installedVersionCode;
  const rows = st.items
    .flatMap((r) => r.assets.map((a) => ({ r, a })))
    .map(({ r, a }) => {
      const current = have != null && sameVersion(r.tag, app.installedVersion);
      const cmp = verCmp(r.tag, app.installedVersion);
      const job = (k) => (appInstalls.has(k) ? ` data-job="${esc(k)}"` : "");
      /* This download, or a copy of the same version backed up from the headset. */
      const kept = dgState.backups.find(
        (b) => b.binaryId === `gh:${a.id}` || (app.packageName && b.packageName === app.packageName && sameVersion(r.tag, b.version))
      );
      const keep = kept
        ? `<span class="dg-saved" title="Kept on this headset — installs with no download">Saved</span>`
        : `<button type="button" class="dl dl-obb" data-gh-save="${esc(a.id)}"${job(`save:gh:${a.id}`)}
            title="Download ${esc(r.tag)} and keep it here, without installing it">Save</button>`;
      const label = have == null ? "Install" : cmp == null ? "Install" : cmp > 0 ? "Update" : "Downgrade";
      const action = current
        ? `<span class="on-headset">On headset</span>`
        : `<button type="button" class="dl" data-gh-install="${esc(a.id)}"${job(`install:gh:${a.id}`)}
            title="${esc(label === "Downgrade" ? `Go back to ${r.tag} — uninstalls first, deleting this app's saved data` : `Install ${r.tag}`)}">${label}</button>`;
      return `<tr${current ? ` class="dg-current"` : ""}>
          <td class="num">${esc(r.tag)}${r.prerelease ? `<span class="dg-obb">pre-release</span>` : ""}</td>
          <td class="num">${esc(r.published || "—")}</td>
          <td class="dg-file" title="${esc(a.name)}">${esc(a.name)}</td>
          <td class="num">${dgSize(a.size)}</td>
          <td class="dg-act">${keep}${action}</td>
        </tr>`;
    })
    .join("");
  return `${head}
    <table>
      <thead><tr><th scope="col">Version</th><th scope="col">Released</th><th scope="col">File</th><th scope="col">Size</th><th scope="col" aria-label="Actions"></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

/** Quest apps the account owns that are not on this headset. */
function dgNotInstalled() {
  const here = new Set(adbInstalled.map((a) => a.packageName));
  return mineList
    .filter((a) => a.id && a.packageName && !here.has(a.packageName) && a.owned !== false)
    .map((a) => ({
      id: a.id,
      packageName: a.packageName,
      name: a.name,
      image: a.image,
      platform: a.platform,
      latest: a.latest ?? null,
      channels: [],
      notInstalled: true,
      installedVersion: null,
      installedVersionCode: null,
    }));
}

function dgReadBackups() {
  try {
    dgState.backups = JSON.parse(window.MetaDBApp.backups());
  } catch {
    dgState.backups = [];
  }
}

function dgSize(bytes) {
  const n = Number(bytes) || 0;
  return n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`;
}

function openDowngrade() {
  dgReadBackups();
  if (!dgState.loaded && !dgState.loading) dgLoad();
  else dgRender();
}

/** After any job: what is installed, and what is kept, may both have changed. */
function dgAfterJob() {
  if (!IN_APP) return;
  dgReadBackups();
  if (headsetAsked) loadHeadsetApps().then(dgRender);
  else dgRender();
}

async function dgLoad(force = false) {
  if (!dgSignedIn()) {
    dgRender();
    return;
  }
  dgState.loading = true;
  dgState.note = "";
  el.dgRefresh.disabled = true;
  el.dgRefresh.textContent = "Refreshing…";
  dgRender();
  try {
    /* The library names the installed apps and carries their art; one already
       on its way (the owned-apps setting) is waited for, not asked again. */
    while (mineLoading) await new Promise((r) => setTimeout(r, 200));
    if (force || mineKind !== "quest" || !mineList.length) await loadEntitlements("quest");
    if (mineNote) dgState.note = mineNote;
    await loadHeadsetApps();
    dgReadBackups();
    dgState.loaded = true;
  } catch (err) {
    dgState.note = err.message;
  }
  dgState.loading = false;
  el.dgRefresh.disabled = false;
  el.dgRefresh.textContent = "Refresh";
  dgRender();
  if (force && dgState.selected) dgSelect(dgState.selected, { again: true });
}

/** Ask for one app's builds, once; Refresh asks again. */
async function dgSelect(pkg, { again = false } = {}) {
  const app = dgApp(pkg);
  if (!app) return;
  dgState.selected = pkg;
  dgReadBackups();
  if (app.side) {
    const repo = repoOf(app);
    if (repo) ghLoad(repo);
    dgRender();
    return;
  }
  const had = dgState.builds.get(app.id);
  if (had?.loading || (had?.builds && !again)) {
    dgRender();
    return;
  }
  dgState.builds.set(app.id, { loading: true });
  dgRender();
  try {
    const latest = await checkApp(app);
    results.set(keyOf(app), { state: "info", latest });
    versionCache.set(app.id, latest.builds);
    if (loadSettings().obb) await findObbs(latest.channels);
    dgState.builds.set(app.id, { builds: latest.builds });
  } catch (err) {
    dgState.builds.set(app.id, { error: err.message });
  }
  if (dgState.selected === pkg) dgRender();
}

function dgArt(a) {
  /* An installed app the store has no art for still has its own icon. */
  const image = a?.image || (a?.packageName && a.installedVersionCode != null ? dgHeadsetIcon(a.packageName) : null);
  return image
    ? `<img class="dg-art" src="${esc(image)}" alt="" loading="lazy">`
    : `<span class="dg-art"></span>`;
}

/* Icons read off the headset, for apps the store has no art for — sideloaded
   ones, and APKs of the reader's own. Asked once each and remembered. */
const dgIcons = new Map();

function dgHeadsetIcon(pkg, backupId = null) {
  const key = backupId ? `b:${backupId}` : `p:${pkg}`;
  if (!dgIcons.has(key)) {
    let uri = null;
    try {
      uri = backupId ? window.MetaDBApp.backupIcon(backupId) : window.MetaDBApp.appIcon(pkg);
    } catch {}
    dgIcons.set(key, uri);
  }
  return dgIcons.get(key);
}

/**
 * Name and art from the store for packages it sells that the library does not
 * cover. `known` is a package lookup already in hand (package -> { id, name });
 * without one the packages are looked up first. One search per new app, for its
 * square cover — the only reply that carries one by name — and every answer is
 * kept, so each package costs this once. Resolves true when anything changed.
 */
async function fillStoreArt(pkgs, known = null) {
  const owned = ownedByPackage();
  const want = [...new Set(pkgs)].filter(
    (p) =>
      p &&
      !owned.get(p)?.image &&
      (!storeArt.has(p) || (storeArt.get(p) && !storeArt.get(p).image && !storeArtTried.has(p)))
  );
  if (!want.length || storeArtAsking || !dgSignedIn()) return false;
  storeArtAsking = true;
  try {
    if (!known) {
      try {
        known = await lookupPackages(want);
      } catch (err) {
        /* No match at all is an answer; anything else (no token, offline) is not. */
        if (!/no recognisable app IDs/.test(err.message)) return false;
        known = new Map();
      }
    }
    const hits = want.filter((p) => known.get(p)?.id);
    const unnamed = hits.filter((p) => !known.get(p).name).map((p) => known.get(p).id);
    const names = unnamed.length ? await storeNames(unnamed).catch(() => new Map()) : new Map();
    for (const p of want) {
      storeArtTried.add(p);
      const hit = known.get(p);
      if (!hit?.id) {
        if (!known.has(p)) storeArt.set(p, null);
        continue;
      }
      const name = hit.name || names.get(String(hit.id)) || null;
      let image = null;
      if (name) {
        try {
          image = (await searchStore(name, { limit: 10 })).find((r) => r.id === String(hit.id))?.image ?? null;
        } catch {}
      }
      /* Search leaves some out — environments, system apps. Their store page
         still has art: a square one if it has any, else the hero, cropped. */
      if (!image) {
        try {
          const media = (await appPage(hit.id)).media;
          const pick = (labels) => media.find((m) => labels.includes(m.label))?.uri;
          image = pick(["Cover", "Icon", "Icon (VR)"]) ?? pick(["Hero", "Landscape"]) ?? null;
        } catch {}
      }
      storeArt.set(p, { id: String(hit.id), name, image });
    }
    try {
      localStorage.setItem(STORE_ART_KEY, JSON.stringify(Object.fromEntries(storeArt)));
    } catch {}
    return true;
  } finally {
    storeArtAsking = false;
  }
}

/** The art an app has anywhere: the installed list, then the library, the store, then the headset. */
function dgArtFor(pkg, backupId = null) {
  const known = dgApp(pkg) ?? mineList.find((a) => a.packageName === pkg);
  if (known?.image) return known;
  if (storeArt.get(pkg)?.image) return storeArt.get(pkg);
  const image = (backupId && dgHeadsetIcon(pkg, backupId)) || (installedCode(pkg) >= 0 ? dgHeadsetIcon(pkg) : null);
  return image ? { image } : null;
}

function dgRender() {
  if (!IN_APP) return;
  const signed = dgSignedIn();
  const tab = dgState.tab;
  for (const t of el.dgTabs) {
    const on = t.dataset.dgTab === tab;
    t.classList.toggle("on", on);
    t.setAttribute("aria-selected", String(on));
  }
  el.dgSignOut.hidden = !signed;
  el.dgRefresh.hidden = tab !== "apps" || !signed;
  el.dgQ.hidden = tab === "apps" && !signed;
  el.dgSignIn.hidden = tab !== "apps" || signed;
  el.dgBody.hidden = tab !== "apps" || !signed;
  el.dgBackups.hidden = tab !== "backups";
  el.dgHistory.hidden = tab !== "history";
  syncAppSignIn();

  const q = el.dgQ.value.trim().toLowerCase();
  const hit = (a) =>
    !q || (a.name ?? "").toLowerCase().includes(q) || (a.packageName ?? "").toLowerCase().includes(q);

  if (tab === "backups") return dgRenderBackups(hit);
  if (tab === "history") return dgRenderHistory(hit);
  if (!signed) return;

  const apps = adbApps.filter(hit).sort((a, b) => a.name.localeCompare(b.name));
  const side = adbSide.filter(hit);
  dgState.more = el.dgShowAll.checked ? dgNotInstalled().sort((a, b) => a.name.localeCompare(b.name)) : [];
  const more = dgState.more.filter(hit);

  el.dgCount.textContent = dgState.loading
    ? "Looking at this headset…"
    : dgState.note
      ? dgState.note
      : adbApps.length || dgState.more.length
        ? (() => {
            /* With not-installed apps shown, the count is every store app listed. */
            const all = adbApps.length + dgState.more.length;
            const listed = apps.length + more.length;
            return `${listed === all ? plural(all, "app") : `${listed} of ${plural(all, "app")}`} from the store`;
          })()
        : dgState.loaded
          ? "No store apps are installed."
          : "";
  el.dgCount.classList.toggle("warn", Boolean(dgState.note) && !dgState.loading);

  el.dgApps.innerHTML = apps
    .map(
      (a) => `<li><button type="button" class="dg-app" data-dg-app="${esc(a.packageName)}"
          aria-current="${a.packageName === dgState.selected}">${dgArt(a)}
          <span class="dg-text"><span class="dg-name">${esc(a.name)}</span>
          <span class="dg-ver">${esc(a.installedVersion ?? "—")} · ${a.installedVersionCode ?? "—"}</span></span>${
            adbBehind(a) ? `<span class="dg-new">Update</span>` : ""
          }</button></li>`
    )
    .join("");

  el.dgMoreH.hidden = !more.length;
  el.dgMore.innerHTML = more
    .map(
      (a) => `<li><button type="button" class="dg-app" data-dg-app="${esc(a.packageName)}"
          aria-current="${a.packageName === dgState.selected}">${dgArt(a)}
          <span class="dg-text"><span class="dg-name">${esc(a.name)}</span>
          <span class="dg-ver">${esc(a.latest?.version ?? "—")} · ${a.latest?.versionCode ?? "—"}</span></span></button></li>`
    )
    .join("");

  const repoOnly = Object.entries(readRepos())
    .filter(([key]) => !adbSide.some((x) => x.packageName === key))
    .map(([key, r]) => ({ key, name: r.name || r.repo, repo: r.repo, packageName: key.startsWith("gh:") ? "" : key }))
    .filter(hit)
    .sort((a, b) => a.name.localeCompare(b.name));
  el.dgSide.innerHTML = side
    .map((a) => {
      const kept = dgState.backups.filter((k) => k.packageName === a.packageName).length;
      return `<li><button type="button" class="dg-app" data-dg-app="${esc(a.packageName)}"
          aria-current="${a.packageName === dgState.selected}">${dgArt({ image: dgHeadsetIcon(a.packageName) })}
          <span class="dg-text"><span class="dg-name">${esc(a.name)}</span>
          <span class="dg-ver">${esc(a.version ?? "—")} · ${a.versionCode ?? "—"}</span></span>${
            kept ? `<span class="dg-new dg-off">${plural(kept, "backup")}</span>` : ""
          }</button></li>`;
    })
    .concat(
      repoOnly.map(
        (a) => `<li><button type="button" class="dg-app" data-dg-app="${esc(a.key)}"
          aria-current="${a.key === dgState.selected}">${dgArt(null)}
          <span class="dg-text"><span class="dg-name">${esc(a.name)}</span>
          <span class="dg-ver">${esc(a.repo)} · not installed</span></span></button></li>`
      )
    )
    .join("");

  dgRenderDetail();
}

/** A kept copy of exactly this build, if there is one. */
function dgKept(pkg, code, binaryId) {
  return (
    dgState.backups.find(
      (k) => (binaryId && k.binaryId === String(binaryId)) || (k.packageName === pkg && k.versionCode === code)
    ) ?? null
  );
}

function dgRenderDetail() {
  const app = dgApp(dgState.selected);
  if (!app) {
    el.dgDetail.innerHTML = adbApps.length
      ? `<p class="dg-empty">Pick an app to see every build it has had.</p>`
      : "";
    return;
  }
  if (app.side) return dgRenderSideDetail(app);

  const st = dgState.builds.get(app.id);
  let body;
  if (!st || st.loading) {
    body = `<p class="dg-empty">Asking the store for its builds…</p>`;
  } else if (st.error) {
    body = `<p class="dg-empty warn">${esc(st.error)}</p>`;
  } else {
    /* Released builds only: the rest never reached a channel, and the store
       refuses to hand them out. */
    const rows = st.builds
      .filter((b) => b.channels.length && b.id)
      .map((b) => {
        const current = b.versionCode === app.installedVersionCode;
        const older = app.installedVersionCode && b.versionCode < app.installedVersionCode;
        const kept = dgKept(app.packageName, b.versionCode, b.id);
        const job = (k) => (appInstalls.has(k) ? ` data-job="${esc(k)}"` : "");
        /* The quieter action in front of the blue one: keep a copy. For the
           build on the headset that is a backup of what is installed — no
           download — and for the rest it saves the download. */
        const keep = kept
          ? `<span class="dg-saved" title="Kept on this headset — installs with no download">Saved</span>`
          : current
            ? `<button type="button" class="dl dl-obb" data-backup-installed${job(`backup:${app.packageName}`)}
                title="Keep a copy of the version on this headset, expansion file and all">Back up</button>`
            : `<button type="button" class="dl dl-obb" data-save-build="${esc(b.id)}" data-version="${esc(b.version)}"${job(`save:${b.id}`)}
                title="Download ${esc(b.version)} and keep it here, without installing it">Save</button>`;
        const action = current
          ? `<span class="on-headset">On headset</span>`
          : `<button type="button" class="dl" data-install-build="${esc(b.id)}"${job(`install:${b.id}`)}
              data-version="${esc(b.version)}" data-code="${b.versionCode ?? ""}"
              title="${esc(older ? `Go back to ${b.version} — uninstalls first, deleting this app's saved data` : `Install ${b.version}`)}">${
              older ? "Downgrade" : app.installedVersionCode == null ? "Install" : "Update"
            }</button>`;
        return `<tr${current ? ` class="dg-current"` : ""}>
            <td class="num">${esc(b.version)}${obbs.has(String(b.id)) ? `<span class="dg-obb">+ OBB</span>` : ""}</td>
            <td class="num">${b.versionCode ?? "—"}</td>
            <td class="num">${b.releasedAt ?? "—"}</td>
            <td>${esc(b.channels.join(", "))}</td>
            <td class="dg-act">${keep}${action}</td>
          </tr>`;
      })
      .join("");
    body = rows
      ? `<p class="dg-warn">Going back to an older build uninstalls the app first, which deletes its saved data on this headset. Updating keeps it. Back up the version you are on first if you may want it again.</p>
         <table>
           <thead><tr><th scope="col">Version</th><th scope="col">Build</th><th scope="col">Released</th><th scope="col">Channel</th><th scope="col" aria-label="Actions"></th></tr></thead>
           <tbody>${rows}</tbody>
         </table>`
      : `<p class="dg-empty">The store lists no released builds for this app.</p>`;
  }

  el.dgDetail.innerHTML = `<div class="dg-head">${dgArt(app)}
      <div><h2>${esc(app.name)}</h2><div class="dg-pkg">${esc(app.packageName)}</div>
      <p class="dg-now">${
        app.installedVersionCode == null
          ? "Not installed on this headset"
          : `On this headset: ${esc(app.installedVersion ?? "—")} (build ${app.installedVersionCode})`
      }</p></div>${app.installedVersionCode == null ? "" : dgHeadActions(app)}
    </div>${body}`;
}

/** Top right of an installed app: keep a copy of the version on it, or remove it. */
function dgHeadActions(app) {
  const key = `backup:${app.packageName}`;
  const job = appInstalls.has(key) ? ` data-job="${esc(key)}"` : "";
  return `<div class="dg-head-acts"><button type="button" data-backup-installed${job}
      title="Keep a copy of the version on this headset, expansion file and all">Back up</button>${dgUninstallButton(app)}</div>`;
}

function dgUninstallButton(app) {
  const key = `uninstall:${app.packageName}`;
  const job = appInstalls.has(key) ? ` data-job="${esc(key)}"` : "";
  return `<button type="button" class="dg-uninstall" data-uninstall${job} title="Remove ${esc(app.name)} from this headset, and its saved data">Uninstall</button>`;
}

/**
 * A sideloaded app: the store has no builds of it, so what there is to offer
 * is a copy of the version installed, and the copies already kept.
 */
function dgRenderSideDetail(app) {
  if (app.adding) {
    el.dgDetail.innerHTML = `<div class="dg-head">${dgArt(null)}
        <div><h2>Versions from GitHub</h2>
        <p class="dg-now">For an app that publishes its APKs as GitHub releases.</p></div>
      </div>
      <p class="dg-warn">Name its repo and every release with an APK is listed, to install or keep. Once one is installed, it shows under Unknown sources like any other app, with its versions beside it.</p>
      ${dgGithubSection(app)}`;
    return;
  }
  if (app.repoOnly) {
    el.dgDetail.innerHTML = `<div class="dg-head">${dgArt(null)}
        <div><h2>${esc(app.name)}</h2><div class="dg-pkg">${esc(app.packageName ?? app.repo)}</div>
        <p class="dg-now">Not installed on this headset</p></div>
      </div>
      ${dgGithubSection(app)}`;
    return;
  }
  const kept = dgState.backups
    .filter((b) => b.packageName === app.packageName)
    .sort((x, y) => y.versionCode - x.versionCode);
  el.dgDetail.innerHTML = `<div class="dg-head">${dgArt({ image: dgHeadsetIcon(app.packageName) })}
      <div><h2>${esc(app.name)}</h2><div class="dg-pkg">${esc(app.packageName)}</div>
      <p class="dg-now">On this headset: ${esc(app.installedVersion ?? "—")} (build ${app.installedVersionCode ?? "—"})</p></div>${dgHeadActions(app)}
    </div>
    <p class="dg-warn">Not in the store. If it publishes its APKs on GitHub, its versions can be listed below; either way a copy of it can be kept, and put back later. Going back to an older version uninstalls the app first, which deletes its saved data on this headset.</p>
    ${dgGithubSection(app)}
    <h3 class="dg-group">Kept on this headset</h3>
    ${
      kept.length
        ? dgBackupTable(kept, app.installedVersionCode)
        : `<p class="dg-empty">No copies of it yet. Back up keeps one.</p>`
    }`;
}

/* Backups: one entry per app on the left — however many versions of it are
   kept — and that app's versions on the right, the same split as Apps. */
function dgBackupGroups() {
  const groups = new Map();
  for (const b of dgState.backups) {
    if (!groups.has(b.packageName)) {
      groups.set(b.packageName, { packageName: b.packageName, name: b.name, items: [], size: 0 });
    }
    const g = groups.get(b.packageName);
    g.items.push(b);
    g.size += Number(b.size) || 0;
    /* The name the store gives it, when one of the copies came from the store. */
    if (b.source !== "file") g.name = b.name;
  }
  const owned = ownedByPackage();
  for (const g of groups.values()) {
    g.items.sort((x, y) => y.versionCode - x.versionCode);
    /* Only APKs of the reader's own: the store's name, when it sells the app. */
    if (g.items.every((b) => b.source === "file")) {
      g.name = owned.get(g.packageName)?.name || storeArt.get(g.packageName)?.name || g.name;
    }
  }
  return [...groups.values()].sort((x, y) => x.name.localeCompare(y.name));
}

function dgRenderBackups(hit) {
  const groups = dgBackupGroups();
  const own = groups.filter((g) => g.items.every((b) => b.source === "file")).map((g) => g.packageName);
  fillStoreArt(own).then((changed) => changed && dgState.tab === "backups" && dgRender());
  const shown = groups.filter(hit);
  const total = groups.reduce((n, g) => n + g.size, 0);
  if (dgState.backupSel && !groups.some((g) => g.packageName === dgState.backupSel)) dgState.backupSel = null;

  el.dgBackupsCount.textContent = groups.length
    ? `${shown.length === groups.length ? plural(groups.length, "app") : `${shown.length} of ${plural(groups.length, "app")}`}, ${dgSize(total)}`
    : "";
  el.dgBackupApps.innerHTML = shown
    .map((g) => {
      const art = dgArtFor(g.packageName, g.items[0].id);
      const have = installedCode(g.packageName);
      return `<li><button type="button" class="dg-app" data-backup-app="${esc(g.packageName)}"
          aria-current="${g.packageName === dgState.backupSel}">${dgArt(art)}
          <span class="dg-text"><span class="dg-name">${esc(g.name)}</span>
          <span class="dg-ver">${plural(g.items.length, "version")} · ${dgSize(g.size)}</span></span>${
            have < 0 ? `<span class="dg-new dg-off">Not installed</span>` : ""
          }</button></li>`;
    })
    .join("");
  el.dgBackupsEmpty.hidden = shown.length > 0;
  el.dgBackupsEmpty.textContent = groups.length
    ? "Nothing matches."
    : "No backups yet. Builds you install or save from Apps are kept here, Back up keeps the version you are on, and + Add APK brings in your own.";

  dgRenderBackupDetail(groups.find((g) => g.packageName === dgState.backupSel) ?? null);
}

function dgRenderBackupDetail(g) {
  if (!g) {
    el.dgBackupDetail.innerHTML = dgState.backups.length
      ? `<p class="dg-empty">Pick an app to see the versions kept of it.</p>`
      : "";
    return;
  }
  const have = installedCode(g.packageName);
  el.dgBackupDetail.innerHTML = `<div class="dg-head">${dgArt(dgArtFor(g.packageName, g.items[0].id))}
      <div><h2>${esc(g.name)}</h2><div class="dg-pkg">${esc(g.packageName)}</div>
      <p class="dg-now">${have >= 0 ? `On this headset: ${esc(installedName(g.packageName) ?? "—")} (build ${have})` : "Not installed on this headset"}</p></div>
    </div>
    <p class="dg-warn">Installing from a backup needs no download, and works signed out. Going back to an older build uninstalls the app first, which deletes its saved data on this headset.</p>
    ${dgBackupTable(g.items, have)}`;
}

/** Kept copies of one app as a table: install any of them, or delete it. */
function dgBackupTable(items, have) {
  have = have ?? -1;
  const rows = items
    .map((b) => {
      const current = have === b.versionCode;
      const key = `restore:${b.id}`;
      const queued = appInstalls.get(key);
      const job = queued ? ` data-job="${esc(key)}"` : "";
      const action = current
        ? `<span class="on-headset">On headset</span>`
        : `<button type="button" class="dl" data-restore="${esc(b.id)}"${job}
            title="${esc(have > b.versionCode ? `Go back to ${b.version} — uninstalls first, deleting this app's saved data` : `Install ${b.version} from this backup — no download`)}">${
            have < 0 ? "Install" : have > b.versionCode ? "Downgrade" : "Update"
          }</button>`;
      const from = b.source === "headset" ? "This headset" : b.source === "file" ? "Your APK" : "Download";
      return `<tr${current ? ` class="dg-current"` : ""}>
          <td class="num">${esc(b.version)}${b.obbs?.length ? `<span class="dg-obb">+ OBB</span>` : ""}</td>
          <td class="num">${b.versionCode}</td>
          <td class="num">${new Date(b.savedAt).toISOString().slice(0, 10)}</td>
          <td title="${esc(b.fileName ?? "")}">${from}</td>
          <td class="num">${dgSize(b.size)}</td>
          <td class="dg-act"><button type="button" class="ptc-btn" data-delete-backup="${esc(b.id)}">Delete</button> ${action}</td>
        </tr>`;
    })
    .join("");
  return `<table>
      <thead><tr><th scope="col">Version</th><th scope="col">Build</th><th scope="col">Kept</th><th scope="col">From</th><th scope="col">Size</th><th scope="col" aria-label="Actions"></th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

const HISTORY_WORDS = {
  ...JOB_WORDS,
  deleted: "Deleted backup",
  cancelled: "Cancelled",
  failed: "Failed",
};

function dgRenderHistory(hit) {
  const all = readHistory();
  const shown = all.filter(hit);
  const ver = (v) => (v ? `${esc(v.version ?? "—")} <span class="dg-obb">${esc(v.code ?? "")}</span>` : "—");
  /* The same app fills many rows, and finding its art reads the repo list and
     asks the headset app what is installed — once per app, not once per row. */
  const art = new Map();
  const artFor = (pkg, backup) => {
    const key = `${pkg}|${backup ?? ""}`;
    if (!art.has(key)) art.set(key, dgArt(dgArtFor(pkg, backup)));
    return art.get(key);
  };
  el.dgHistoryRows.innerHTML = shown
    .map(
      (h) => `<tr>
          <td class="num">${new Date(h.at).toISOString().slice(0, 16).replace("T", " ")}</td>
          <td class="name"><span class="dg-cell">${artFor(h.packageName, h.backup ?? null)}${esc(h.name ?? h.packageName ?? "—")}</span></td>
          <td${h.action === "failed" ? ` class="warn"` : ""} title="${esc(h.text ?? "")}">${esc(HISTORY_WORDS[h.action] ?? h.action)}${
            h.text && (h.action === "failed" || h.action === "cancelled") ? `: ${esc(h.text)}` : ""
          }</td>
          <td class="num">${ver(h.from)}</td>
          <td class="num">${ver(h.to)}</td>
        </tr>`
    )
    .join("");
  el.dgHistoryClear.disabled = !all.length;
  el.dgHistoryEmpty.hidden = shown.length > 0;
  el.dgHistoryEmpty.textContent = all.length
    ? "Nothing matches."
    : "Nothing yet. Installs, updates, downgrades, saves and backups made here are listed as they happen.";
}

/* ---------- Get the app ----------
   The headset app's APK, served beside the site (android/build.sh PUBLISH=1),
   for the Quest Browser to download or for the ADB screen to put on. */
function initGetApp() {
  document.getElementById("getappAdb")?.addEventListener("click", installAppOverAdb);
  if (!IN_APP) return;
  el.dgAppUpdate.addEventListener("click", () => offerAppUpdate(el.dgAppUpdate));
  document.getElementById("appCheck").addEventListener("click", () => checkAppUpdate({ quiet: false }));
  /* Once a launch, after setup: is a newer MetaDB published beside the site? */
  setTimeout(() => checkAppUpdate(), 1500);
}

/* ---------- the app's own update check ----------
   The site part of the app is always current — it is the live site. What can
   go stale is the app around it (sign-in, the installer, the relay), so the app
   compares its own build with the one published at downloads/MetaDB.json, and
   offers the newer one. */
function appOwnVersion() {
  try {
    return JSON.parse(window.MetaDBApp.appVersion?.() ?? "{}");
  } catch {
    return {};
  }
}

async function checkAppUpdate({ quiet = true } = {}) {
  if (!IN_APP) return;
  const mine = appOwnVersion();
  const out = document.getElementById("appVersionOut");
  const button = document.getElementById("appCheck");
  if (!quiet) {
    button.disabled = true;
    button.textContent = "Checking…";
  }
  let info = null;
  try {
    const res = await fetch(APP_INFO, { cache: "no-store" });
    if (res.ok && /json/.test(res.headers.get("content-type") ?? "")) info = await res.json();
  } catch {}
  appUpdate = info && mine.versionCode && Number(info.versionCode) > Number(mine.versionCode) ? info : null;

  el.dgAppUpdate.hidden = !appUpdate;
  if (appUpdate) el.dgAppUpdate.textContent = `Update MetaDB to ${appUpdate.version}`;
  document.getElementById("appVersionText").textContent =
    `MetaDB ${mine.versionName ?? "?"} (build ${mine.versionCode ?? "?"})` +
    (info ? ` · newest published: ${info.version} (build ${info.versionCode})` : "");

  if (!quiet) {
    button.disabled = false;
    button.textContent = "Check for updates";
    out.classList.toggle("bad", !info);
    out.textContent = appUpdate
      ? `MetaDB ${appUpdate.version} is out. Press Update MetaDB at the top of Downgrade, or here.`
      : info
        ? "MetaDB is up to date."
        : "Could not read the published version — try again in a moment.";
    if (appUpdate) startAppUpdateOffer(out);
  } else if (appUpdate && !appUpdateNoticed) {
    appUpdateNoticed = true;
    uiNotice(`MetaDB ${appUpdate.version} is out — press Update MetaDB at the top to install it.`, "plain");
  }
}

/* The same update, offered beside Check for updates in Settings. */
function startAppUpdateOffer(out) {
  if (out.querySelector("button")) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "linkbtn";
  b.textContent = "Update now";
  b.addEventListener("click", () => offerAppUpdate(b));
  out.append(" ", b);
}

/* What changed, from the changelog the release was published with, before the
   download starts. A release published without one goes straight to the update. */
async function offerAppUpdate(button) {
  const changes = Array.isArray(appUpdate?.changes) ? appUpdate.changes : [];
  if (changes.length) {
    const go = await uiConfirm({
      title: `What's new in MetaDB ${appUpdate.version}`,
      text: "MetaDB closes while Android replaces it; your sign-in and backups stay.",
      list: changes,
      yes: "Update",
      no: "Not now",
    });
    if (!go) return;
  }
  startAppUpdate(button);
}

/* Download the published APK and hand it to Android, which closes MetaDB to
   replace it. A history entry is not written: the app is gone before it could. */
function startAppUpdate(button) {
  const key = "selfupdate";
  if (jobPressed(key)) return;
  appJob(key, { app: { name: "MetaDB", packageName: "dev.toastconcern.metadb" }, button });
  window.MetaDBApp.updateApp(key, APP_APK);
}

/* Version and size, read from the file published beside the APK — asked once,
   and only when this screen opens. */
async function showAppInfo() {
  if (appInfoAsked) return;
  appInfoAsked = true;
  const out = document.getElementById("getappInfo");
  try {
    const res = await fetch(APP_INFO, { cache: "no-store" });
    if (!res.ok) throw new Error();
    const info = await res.json();
    out.textContent = `Version ${info.version} · ${Math.max(1, Math.round(info.size / 1024))} KB · built ${info.built}`;
  } catch {
    out.textContent = "";
  }
}

/** Put the app on the headset connected on the ADB screen. */
async function installAppOverAdb() {
  const button = document.getElementById("getappAdb");
  const say = (text, bad = false) => {
    const out = document.getElementById("getappOut");
    out.textContent = text;
    out.classList.toggle("bad", bad);
  };
  if (!adb) {
    say("Connect the headset on the ADB screen first, then come back and press this again.", true);
    return;
  }
  const label = button.textContent;
  button.disabled = true;
  try {
    button.textContent = "Downloading…";
    const res = await fetch(APP_APK, { cache: "no-store" });
    if (!res.ok) throw new Error(`the APK returned ${res.status}`);
    const blob = await res.blob();
    const { installApk } = await import("./adb.js?v=149");
    await installApk(adb, blob, { onProgress: (t) => (button.textContent = t) });
    say("MetaDB is on the headset — it is in the library, under Unknown sources.");
  } catch (err) {
    say(`Could not install it: ${err.message}`, true);
  } finally {
    button.textContent = label;
    button.disabled = false;
  }
}

/* ---------- Updater (User → Headsets → Updater) ----------
   The requests the headset's own OSUpdater app makes to Meta, for any of the
   account's headsets: which OS build it would be handed, or a build asked for by
   number. A browser cannot install it, so every result is listed with its download.

   One button switches the whole screen between two modes, remembered:
   - Easy is the OS build check and nothing else: pick headsets, and each one's model
     gives the device type and every update path is asked for.
   - Advanced is both sections — OS build and Specific build — typed by hand. Every box starts empty, and a box left empty is not
     sent — not as a parameter, not as a piece of the fields string. Fill in what the
     headset sends puts the headset's own values in, to edit from. The fields box
     follows the boxes that build it until it is typed in.
   Nothing goes out until Check / Send is pressed. Choices are kept in UPD_KEY.
   Data layer in check.js: otaRequest, otaParams, OTA_DEVICE_TYPES, OTA_SELECTION. */

const UPD_KEY = "metadb.updaterOpts";

/* One Advanced box. group: which fieldset it sits in. param: sent as a query
   parameter. part: a modifier inside the fields string — .name(value). fill: what the
   headset itself sends, for "Fill in what the headset sends". */
const updBox = (key, label, group, extra = {}) => ({ key, label, group, ...extra });
/* Every request goes to graph.oculus.com/firmware_ota_update, as the headset's do. */
const UPD_HOST = "graph.oculus.com";
const UPD_PATH = "/firmware_ota_update";
const UPD_GROUPS = [
  ["where", "Token"],
  ["device", "The headset"],
  ["fields", "Inside fields"],
  ["sent", "Sent as written"],
];
const UPD_WHERE = [
  updBox("token", "access_token", "where", { secret: true, placeholder: "your updater token", hint: "Empty sends your saved updater token (made from your FRL token if there is none). frl sends your FRL token itself; public sends the updater app's own token." }),
];
const UPD_DEVICE = [
  updBox("device_serial", "device_serial", "device", { param: true, area: true, hint: "One a line, or comma-separated, to check several." }),
  updBox("device_type", "device_type", "device", { param: true, list: "updTypes", placeholder: "ota.eureka.user" }),
];
const UPD_TAIL = [
  updBox("also", "Other fields", "fields", { fill: "update_interval", placeholder: "update_interval", hint: "Put in front of the rest of fields, comma-separated." }),
  updBox("fields", "fields", "sent", { param: true, area: true, fields: true, hint: "Built from Inside fields until you type in it." }),
  updBox("extra", "Extra parameters", "sent", { area: true, placeholder: "name=value, one a line", hint: "Sent as they are, and win over a box of the same name." }),
];
const UPD_ADV = {
  os: {
    root: "ota",
    boxes: [
      ...UPD_WHERE,
      ...UPD_DEVICE,
      updBox("version", "version", "device", { param: true, fill: "1", hint: "The build the headset is on. 1 is any build." }),
      updBox("device_managed_mode", "device_managed_mode", "device", { param: true, fill: "-1", hint: "-1 an ordinary headset, 3 paired to a local update source, 4 postponed by policy." }),
      updBox("full_update_only", "full_update_only", "device", { param: true, fill: "false", hint: "true asks for a whole OS image." }),
      updBox("sdk_version", "sdk_version", "fields", { part: true, hint: "34 on Android 14." }),
      updBox("security_patch_time", "security_patch_time", "fields", { part: true, placeholder: "YYYY-MM-DD" }),
      updBox("show_all_paths", "show_all_paths", "fields", { part: true, fill: "true", hint: "false returns only the next step from version." }),
      updBox("minor_release_only", "minor_release_only", "fields", { part: true, hint: "In the app, never sent by the headset." }),
      updBox("selection", "Selection", "fields", { area: true, fill: OTA_SELECTION, placeholder: "{download_uri,target_version,…}", hint: "What Meta returns for each build." }),
      ...UPD_TAIL,
    ],
  },
  build: {
    root: "ota",
    boxes: [
      ...UPD_WHERE,
      ...UPD_DEVICE.map((b) => (b.key === "device_serial" ? { ...b, area: false, hint: "One serial." } : b)),
      updBox("version", "version", "device", { param: true, fill: "1", hint: "The build the headset is on. Empty sends 1 — Meta refuses this check without it." }),
      updBox("device_managed_mode", "device_managed_mode", "device", { param: true, fill: "-1", hint: "-1 an ordinary headset, 4 postponed by policy." }),
      updBox("full_update_only", "full_update_only", "device", { param: true, fill: "false" }),
    ],
  },
};

const UPD_SECTIONS = [
  ["os", "OS build", "Which OS builds Meta's updater would hand the headset, each with its download."],
  ["build", "Specific build", "Ask for a build by its number, or count up from a build incremental to find the builds Meta has."],
];

function updDefaults() {
  const adv = {};
  for (const [sec, { boxes }] of Object.entries(UPD_ADV)) {
    adv[sec] = Object.fromEntries(boxes.filter((b) => !b.secret).map((b) => [b.key, ""]));
  }
  return {
    mode: "easy",
    easy: { serials: [] },
    find: { build: "", sweepBuild: "", prefix: "", from: "", to: "", suffix: "", rate: "2", workers: "2" },
    adv,
    edited: { os: false, build: false },
  };
}
function loadUpd() {
  const d = updDefaults();
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(UPD_KEY) || "{}") || {};
  } catch {}
  const pick = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
  return {
    mode: saved.mode === "advanced" ? "advanced" : "easy",
    easy: { ...d.easy, ...pick(saved.easy) },
    find: { ...d.find, ...pick(saved.find) },
    adv: Object.fromEntries(Object.keys(d.adv).map((s) => [s, { ...d.adv[s], ...pick(pick(saved.adv)[s]) }])),
    edited: { ...d.edited, ...pick(saved.edited) },
  };
}
function saveUpd(opts) {
  try {
    localStorage.setItem(UPD_KEY, JSON.stringify(opts));
  } catch {}
}
/** Change the saved choices in place and keep them. */
function editUpd(change) {
  const now = loadUpd();
  change(now);
  saveUpd(now);
  return now;
}
/* Tokens typed into Advanced are kept for this visit only, never saved. */
const updTokens = {};

/** The OTA device_type ("ota.<flavor>.user") for a headset's hwm_device_type
    ("OCULUS_EUREKA" -> ota.eureka.user), via the catalog so vr_monterey etc. map right. */
function otaTypeFor(device) {
  const code = String(device.deviceType || "").replace(/^OCULUS_/, "");
  const hit = otaCatalogFor(device);
  return hit ? hit.type : code ? `ota.${code.toLowerCase()}.user` : "";
}
/** A headset's catalog entry, by the codename it reports (hmd, or one of hwm). The Xbox
    edition reports PANTHER like any 3S, so it is told apart by its model name. */
function otaCatalogFor(device) {
  const code = String(device.deviceType || "").replace(/^OCULUS_/, "");
  if (code === "PANTHER" && /xbox/i.test(device.model || "")) return OTA_DEVICE_TYPES.find((t) => t.hmd === "XSE_PANTHER");
  return OTA_DEVICE_TYPES.find((t) => t.hmd === code || t.hwm?.includes(code));
}

/** The fields string the boxes of a section make: only the pieces typed in. The
    root (ota / app_update) goes in only when one of its pieces or the selection has
    something in it, and "Other fields" only when typed. */
function updBuildFields(sec, v) {
  const { root, boxes } = UPD_ADV[sec];
  const mods = boxes
    .filter((b) => b.part && String(v[b.key] ?? "").trim() !== "")
    .map((b) => `.${b.key}(${String(v[b.key]).trim()})`)
    .join("");
  const sel = String(v.selection ?? "").trim();
  const main = mods || sel ? `${root}${mods}${sel}` : "";
  return [String(v.also ?? "").trim(), main].filter(Boolean).join(",");
}

/** Split a box of serials: one a line, or separated by commas or spaces. */
const updSerials = (text) => String(text || "").split(/[\s,]+/).filter(Boolean);

/** Every request an Advanced section would send — one per serial — token left out.
    Only what is typed goes in. */
function updAdvRequests(sec, opts) {
  const v = opts.adv[sec];
  const fields = opts.edited[sec] ? String(v.fields ?? "").trim() : updBuildFields(sec, v);
  const base = {};
  for (const b of UPD_ADV[sec].boxes) {
    if (!b.param || b.key === "device_serial") continue;
    const val = b.fields ? fields : String(v[b.key] ?? "").trim();
    if (val !== "") base[b.key] = val;
  }
  for (const line of String(v.extra || "").split("\n")) {
    const m = line.match(/^\s*([^=\s][^=]*?)\s*=\s*(.*?)\s*$/);
    if (m) base[m[1]] = m[2];
  }
  const serials = updSerials(v.device_serial);
  const one = (serial) => ({
    label: serial,
    host: UPD_HOST,
    path: UPD_PATH,
    params: serial ? { device_serial: serial, ...base } : base,
    token: updTokens[sec] || "",
  });
  return serials.length ? serials.map(one) : [one("")];
}

/** A request as text, one parameter a line, the serial masked unless shown. */
function updRequestText(req) {
  const tok = req.token.trim();
  const shown = { ...req.params };
  if (shown.device_serial && !showSerials) shown.device_serial = maskSerial(shown.device_serial);
  shown.access_token =
    tok === "public" ? OTA_PUBLIC_TOKEN : tok === "frl" ? "(your FRL token)" : tok ? "(the token typed above)" : "(your updater token)";
  return `GET https://${req.host}${req.path}\n${Object.entries(shown)
    .map(([k, val]) => `  ${k}=${val}`)
    .join("\n")}`;
}

/* ---- Easy: what each section sends ---- */

/** The headsets Easy can pick from: everything Get headsets returned, owned first. */
function updHeadsets() {
  return sortDevices(deviceList.filter((d) => d.serial), "release").sort((a, b) => (a.ownership === "shared") - (b.ownership === "shared"));
}
const updSerialText = (serial) => (showSerials ? serial : maskSerial(serial));
function updHeadsetLabel(d) {
  return `${d.model || "Headset"} · ${updSerialText(d.serial)}`;
}
/** Easy's OS request for one headset: what the headset sends, from any build. */
function updEasyOs(opts, device) {
  return {
    label: device.serial,
    host: "graph.oculus.com",
    path: "/firmware_ota_update",
    params: otaParams({ serial: device.serial, deviceType: otaTypeFor(device), version: 1, managedMode: 0, showAllPaths: true }),
    token: "",
  };
}
/* ---- running checks ---- */

/** Send a section's requests a few at a time (mapLimit), the button saying how
    many are done. Results keep their order, so each stays under its headset. */
async function updRun(sec, requests) {
  updResults.set(sec, {
    busy: requests.length > 1 ? `Checking 0 of ${requests.length}…` : "Checking…",
    runs: updResults.get(sec)?.runs ?? [],
  });
  renderUpdater();
  let done = 0;
  const runs = await mapLimit(requests, 4, async (req) => {
    let run;
    try {
      run = { label: req.label, json: await otaRequest(req) };
    } catch (e) {
      run = { label: req.label, error: e.message };
    }
    done++;
    const r = updResults.get(sec);
    if (requests.length > 1 && r) {
      r.busy = `Checking ${done} of ${requests.length}…`;
      renderUpdater();
    }
    return run;
  });
  updResults.set(sec, { busy: null, runs });
  renderUpdater();
  return runs;
}

async function updCheckEasy() {
  const opts = loadUpd();
  const picked = updHeadsets().filter((d) => opts.easy.serials.includes(d.serial));
  if (!picked.length) return updNote("os", "Pick at least one headset.");
  await updRun("os", picked.map((d) => updEasyOs(opts, d)));
}
function updNote(sec, message) {
  updResults.set(sec, { busy: null, runs: [{ label: "", error: message }] });
  renderUpdater();
}

/* ---- drawing ---- */

function initUpdater() {
  for (const t of OTA_DEVICE_TYPES) el.updTypes.appendChild(new Option(t.label, t.type));
  el.updaterLoad.addEventListener("click", async () => {
    el.updaterLoad.disabled = true;
    el.updaterLoad.textContent = "Loading…";
    try {
      await loadDevices();
    } finally {
      el.updaterLoad.disabled = false;
      el.updaterLoad.textContent = "Get headsets";
      renderUpdater();
    }
  });
  el.updaterMode.addEventListener("click", () => {
    editUpd((now) => (now.mode = now.mode === "advanced" ? "easy" : "advanced"));
    renderUpdater();
  });
  el.updaterSerials.addEventListener("click", () => {
    showSerials = !showSerials;
    renderUpdater();
    renderDevices();
  });
  /* Drawn on arrival (applyView), once the constants below initUpdater exist. */
}

/** The whole screen, rebuilt from the saved choices and the results. Typing in a
    box saves and redraws only what depends on it, so focus is never lost. */
function renderUpdater() {
  if (!el.updaterBody) return;
  el.updaterSerials.textContent = showSerials ? "Hide serials" : "Show serials";
  el.updaterCount.textContent = devicesLoading
    ? "Loading headsets…"
    : devicesNote
      ? devicesNote
      : devicesAsked
        ? `${deviceList.length} headset${deviceList.length === 1 ? "" : "s"} on this account`
        : "";
  const opts = loadUpd();
  const adv = opts.mode === "advanced";
  el.updaterMode.textContent = adv ? "Switch to Easy" : "Switch to Advanced";
  el.updaterMode.setAttribute("aria-pressed", String(adv));
  el.updaterView.dataset.mode = opts.mode;
  el.updaterBody.replaceChildren(
    ...UPD_SECTIONS.filter(([sec]) => adv || sec === "os").map(([sec, title, lead]) => updSectionEl(sec, title, lead, opts))
  );
}

function updSectionEl(sec, title, lead, opts) {
  const box = document.createElement("section");
  box.className = "upd-section";
  box.dataset.updSection = sec;

  const head = document.createElement("header");
  head.className = "upd-sec-head";
  const words = document.createElement("div");
  const h = document.createElement("h3");
  h.className = "upd-title";
  h.textContent = title;
  words.append(h, elp("upd-lead", lead));
  head.appendChild(words);
  box.appendChild(head);

  const body = document.createElement("div");
  body.className = "upd-body";
  if (opts.mode === "advanced") updAdvanced(sec, opts, body);
  else updEasy(opts, body);
  box.append(body);
  if (sec !== "build") box.appendChild(updResultsEl(sec));
  return box;
}

/** A Check button, saying what it is doing while it works. */
function updCheckButton(sec, idle, onClick) {
  const busy = updResults.get(sec)?.busy;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.textContent = busy || idle;
  btn.disabled = !!busy;
  btn.addEventListener("click", onClick);
  return btn;
}

/** The row a section ends its choices on: the button, then a word on what it will do. */
function updActions(button, note) {
  const row = document.createElement("div");
  row.className = "upd-actions";
  row.appendChild(button);
  if (note) row.appendChild(elp("upd-action-note", note));
  return row;
}

/** "Get headsets first" when the list has not been fetched, else null. */
function updNeedHeadsets() {
  if (devicesAsked && !devicesNote && deviceList.length) return null;
  return elp(
    "upd-empty",
    devicesLoading
      ? "Loading this account's headsets…"
      : devicesNote
        ? `Could not list your headsets: ${devicesNote}`
        : devicesAsked
          ? "This account has no headsets. Advanced takes any serial."
          : "Press Get headsets above to choose from this account's headsets."
  );
}

/** A small titled group of choices. */
function updGroup(title, ...children) {
  const g = document.createElement("div");
  g.className = "upd-choice";
  const h = document.createElement("p");
  h.className = "upd-choice-h";
  h.textContent = title;
  g.append(h, ...children);
  return g;
}

/** Headsets as tiles: model over serial, ticked (several) or chosen (one). */
function updTiles(heads, kind, isOn, onPick) {
  const wrap = document.createElement("div");
  wrap.className = "upd-tiles";
  const name = `upd-${kind}-${Math.random().toString(36).slice(2, 8)}`;
  for (const d of heads) {
    const tile = document.createElement("label");
    tile.className = "upd-tile";
    const input = document.createElement("input");
    input.type = kind;
    input.name = name;
    input.checked = isOn(d);
    input.addEventListener("change", () => {
      onPick(d, input.checked);
      if (kind === "radio") for (const t of wrap.querySelectorAll(".upd-tile")) t.classList.toggle("on", t.contains(input));
      else tile.classList.toggle("on", input.checked);
    });
    tile.classList.toggle("on", input.checked);
    const text = document.createElement("span");
    text.className = "upd-tile-text";
    text.innerHTML = `<span class="upd-tile-model">${esc(d.model || "Headset")}</span><span class="upd-tile-serial">${esc(updSerialText(d.serial))}</span>`;
    tile.append(input, text);
    wrap.appendChild(tile);
  }
  return wrap;
}

/** Easy: the account's headsets as tiles, and Check. Each one's model gives the
    device type, and every update path is asked for. */
function updEasy(opts, body) {
  const heads = updHeadsets();
  const missing = updNeedHeadsets();
  if (missing) {
    body.appendChild(missing);
    return;
  }
  const picked = () => loadUpd().easy.serials.filter((s) => heads.some((d) => d.serial === s)).length;
  const note = (n) => (n ? `${n} headset${n === 1 ? "" : "s"} picked` : "Pick a headset to check");
  const actions = updActions(updCheckButton("os", "Check for updates", updCheckEasy), note(picked()));
  const onPick = (d, on) => {
    editUpd((now) => {
      const s = new Set(now.easy.serials);
      on ? s.add(d.serial) : s.delete(d.serial);
      now.easy.serials = heads.map((h) => h.serial).filter((x) => s.has(x));
    });
    actions.querySelector(".upd-action-note").textContent = note(picked());
  };
  /* Your own headsets on one row, the ones shared with you on their own below. */
  const own = heads.filter((d) => d.ownership !== "shared");
  const shared = heads.filter((d) => d.ownership === "shared");
  const isOn = (d) => opts.easy.serials.includes(d.serial);
  if (own.length) body.appendChild(updGroup(shared.length ? "Your headsets" : "Headsets", updTiles(own, "checkbox", isOn, onPick)));
  if (shared.length) body.appendChild(updGroup("Shared with you", updTiles(shared, "checkbox", isOn, onPick)));
  body.appendChild(actions);
}

/* ---- Specific build: ask for one build by number, or find builds by number ----
   The finder is the browser form of quest_ota_enum.py. It sends the request that
   script found to work — version, device_type, device_serial and a bare fields string:
     ota.requested_version(INCR).show_all_paths(true){FIND_SELECTION}
   — for each incremental of a sweep (the script's --sweep): PREFIX + a middle field
   counted up from–to + SUFFIX, e.g. 52641960 + 0000…9999 + 00520. From and to are
   optional; left empty, the middle runs 0000 to 9999.
   Requests are paced (a few a second, a few at once). Meta's "going too fast" refusals
   (codes 368 / 613, HTTP 429) are retried three times four seconds apart, then the
   whole run cools down 30 s, doubling, and gives up after five such blocks — the
   script's own limits. An ota without a download_uri is no build. Numbers already
   tried are skipped on the next run (until Clear), so Stop and Find again resumes.
   A sweep can be started from any build: its incremental splits into the three parts. */

const UPD_FIND_MAX = 10000;
const FIND_SELECTION =
  "{download_uri,extra_install_options,base_version,release_channel_name,creation_time,release_tag,formatted_build_number,build_number_display_name,semantic_version}";
const UPD_RATE_CODES = [368, 613];
const updSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The request a build check goes out as, apart from the build number: what is typed
    in its boxes, and only that. */
function updBuildBase(opts) {
  const v = opts.adv.build;
  const params = {};
  for (const b of UPD_ADV.build.boxes) {
    if (!b.param) continue;
    const val = b.key === "device_serial" ? updSerials(v[b.key])[0] ?? "" : String(v[b.key] ?? "").trim();
    if (val !== "") params[b.key] = val;
  }
  /* Meta answers a requested_version check with only "An unknown error has occurred"
     when version is missing; the script that works always sends 1. */
  params.version ??= "1";
  return { label: params.device_serial || "", host: UPD_HOST, path: UPD_PATH, token: updTokens.build || "", params };
}

/** One build check: the number as requested_version, every path shown. */
function updBuildRequest(base, number) {
  const fields = `ota.requested_version(${number}).show_all_paths(true)${FIND_SELECTION}`;
  return { ...base, params: { ...base.params, fields } };
}

/** The builds in a reply: an ota object or list, without the empty ones. */
function updOtaList(json) {
  const ota = json?.ota;
  if (Array.isArray(ota)) return ota.filter((b) => b && b.download_uri);
  return ota && typeof ota === "object" && ota.download_uri ? [ota] : [];
}

/** The numbers a sweep will try: prefix + the middle counted up + suffix. The middle
    is padded to 4 digits (or to its own width past 9999). Throws when it cannot tell. */
function updCandidates(find) {
  const prefix = String(find.prefix || "").trim();
  const suffix = String(find.suffix || "").trim();
  const from = String(find.from || "").trim() || "0";
  const to = String(find.to || "").trim() || "9999";
  if (!/^\d+$/.test(prefix)) throw new Error("Type the prefix — the digits before the part that counts up.");
  if (!/^\d*$/.test(suffix)) throw new Error("The suffix is digits.");
  if (!/^\d+$/.test(from) || !/^\d+$/.test(to)) throw new Error("From and to are whole numbers.");
  if (Number(to) < Number(from)) throw new Error("To is lower than from.");
  const count = Number(to) - Number(from) + 1;
  if (count > UPD_FIND_MAX) throw new Error(`That is ${count} numbers; one run takes up to ${UPD_FIND_MAX}.`);
  const width = Math.max(4, to.length);
  const out = [];
  for (let m = Number(from); m <= Number(to); m++) out.push(`${prefix}${String(m).padStart(width, "0")}${suffix}`);
  return out;
}

/** Add builds to the one list Specific build shows, skipping any already in it. The
    reply leaves target_version out, as the script's request does: it is the number asked for.
    Returns how many were new. */
function updAddFound(list, n) {
  let added = 0;
  for (const b of list) {
    const key = `${n}>${b.download_uri}`;
    if (updFind.found.some((x) => `${x.foundAt}>${x.download_uri}` === key)) continue;
    updFind.found.push({ ...b, target_version: b.target_version ?? n, foundAt: n });
    added++;
  }
  return added;
}

async function updAskBuild() {
  const opts = loadUpd();
  const n = String(opts.find.build || "").trim();
  const say = (note, bad = false) => updResults.set("build", { busy: null, runs: [], note, bad });
  if (!/^\d+$/.test(n)) {
    say("Type the build incremental to ask for.", true);
    return renderUpdater();
  }
  updResults.set("build", { busy: "Asking…", runs: [] });
  renderUpdater();
  try {
    const list = updOtaList(await otaRequest(updBuildRequest(updBuildBase(opts), n)));
    const added = updAddFound(list, n);
    say(!list.length ? `Nothing came back for ${n}.` : added ? `Added to Builds found below.` : `Already in Builds found below.`);
  } catch (e) {
    say(e.message, true);
  }
  renderUpdater();
}

/** Whether a refusal is Meta saying the requests came too fast. */
const updIsRate = (e) => UPD_RATE_CODES.includes(Number(e?.code)) || e?.status === 429 || /too fast|temporarily blocked/i.test(e?.message || "");

async function updFindRun() {
  if (updFind.running) {
    updFind.stop = true;
    updFind.note = "Stopping after the requests in flight…";
    updDrawFind();
    return;
  }
  const opts = loadUpd();
  const find = opts.find;
  let queue;
  try {
    queue = updCandidates(find);
  } catch (e) {
    Object.assign(updFind, { error: e.message, note: "" });
    renderUpdater();
    return;
  }
  const base = updBuildBase(opts);
  const done = updFind.done;
  const before = queue.length;
  queue = queue.filter((n) => !done.has(n));
  const rate = Math.min(12, Math.max(0.2, Number(find.rate) || 2));
  const workers = Math.min(8, Math.max(1, Math.round(Number(find.workers) || 2)));

  Object.assign(updFind, {
    running: true, stop: false, error: "", note: "",
    tried: 0, total: queue.length, skipped: before - queue.length, errors: 0, current: "",
  });
  renderUpdater();
  if (!queue.length) {
    updFind.running = false;
    updFind.note = "Every one of those numbers has been tried already. Clear to try them again.";
    renderUpdater();
    return;
  }

  /* The pacer: one start every 1/rate seconds across all workers, held back while
     the run cools down from a block. */
  const gate = { next: 0, until: 0, blocks: 0 };
  const gap = 1000 / rate;
  const slot = async () => {
    const now = Date.now();
    const at = Math.max(now, gate.next, gate.until);
    gate.next = at + gap;
    if (at > now) await updSleep(at - now);
  };
  let failsInRow = 0;

  const probe = async (n) => {
    let rateTries = 0;
    for (;;) {
      if (updFind.stop) return false;
      await slot();
      if (updFind.stop) return false;
      updFind.current = n;
      try {
        const json = await otaRequest(updBuildRequest(base, n));
        failsInRow = 0;
        updAddFound(updOtaList(json), n);
        done.add(n);
        return true;
      } catch (e) {
        if (updIsRate(e)) {
          if (++rateTries <= 3) {
            updFind.note = `Meta says slow down — asking for ${n} again in 4 s.`;
            updDrawFind();
            await updSleep(4000);
            continue;
          }
          const now = Date.now();
          if (now >= gate.until) {
            gate.blocks++;
            if (gate.blocks >= 5) {
              updFind.error = "Blocked five times for going too fast. Stop here and wait a few hours before trying again — carrying on only makes the block longer.";
              updFind.stop = true;
              return false;
            }
            const cool = 30000 * 2 ** (gate.blocks - 1);
            gate.until = now + cool;
            gate.next = gate.until;
            updFind.note = `Blocked for going too fast — waiting ${cool / 1000} s, then carrying on (block ${gate.blocks} of 5).`;
            updDrawFind();
          }
          rateTries = 0;
          continue;
        }
        updFind.errors++;
        updFind.lastError = e.message;
        if (++failsInRow >= 10) {
          updFind.error = `Stopped after ten refusals in a row: ${e.message}`;
          updFind.stop = true;
        }
        return false;
      }
    }
  };

  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (queue.length && !updFind.stop) {
        const n = queue.shift();
        await probe(n);
        updFind.tried++;
        /* A "slow down, retrying" note is done with once its request is; a block or a stop stays. */
        if (updFind.note.startsWith("Meta says")) updFind.note = "";
        updDrawFind();
      }
    })
  );
  updFind.running = false;
  updFind.current = "";
  if (updFind.note.startsWith("Stopping")) updFind.note = "Stopped. Find builds again carries on from where it left off.";
  renderUpdater();
}

/** The finder's results as a CSV, the script's columns. */
function updFindCsv() {
  const cols = ["requested_incremental", "base_version", "semantic_version", "formatted_build_number", "build_number_display_name",
    "release_channel_name", "creation_time", "release_tag", "size", "download_uri"];
  const cell = (v) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = updFind.found.map((b) => cols.map((c) =>
    cell(c === "requested_incremental" ? b.foundAt : c === "size" ? (updBytes(b.extra_install_options) || "") : b[c])).join(","));
  const blob = new Blob([[cols.join(","), ...rows].join("\n") + "\n"], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "quest_ota_results.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** The finder's progress and what it has found, redrawn in place while it runs. */
function updDrawFind() {
  const box = el.updaterBody.querySelector("[data-upd-find]");
  if (!box) return;
  box.replaceChildren(...updFindOut());
  const list = el.updaterBody.querySelector("[data-upd-found]");
  if (list) list.replaceWith(updBuildsFound());
  const btn = el.updaterBody.querySelector("[data-upd-find-btn]");
  if (btn) btn.textContent = updFind.running ? "Stop" : "Find builds";
}

function updFindOut() {
  const out = [];
  if (updFind.error) out.push(elp("settings-out bad", updFind.error));
  if (updFind.note) out.push(elp("upd-find-note", updFind.note));
  const found = updFind.found.length;
  if (updFind.total || found) {
    const bits = [
      updFind.running && updFind.current ? `Trying ${updFind.current}` : "",
      updFind.total ? `${updFind.tried} of ${updFind.total} tried` : "",
      updFind.skipped ? `${updFind.skipped} skipped (tried before)` : "",
      updFind.errors ? `${updFind.errors} refused` : "",
      `${found} build${found === 1 ? "" : "s"} found`,
    ].filter(Boolean);
    out.push(elp("upd-find-progress", bits.join(" · ")));
    if (updFind.total) {
      const bar = document.createElement("div");
      bar.className = "upd-find-bar";
      bar.style.setProperty("--done", String(updFind.tried / updFind.total));
      out.push(bar);
    }
  }
  if (updFind.errors && updFind.lastError && !updFind.error) out.push(elp("upd-hint", `Last refusal: ${updFind.lastError}`));
  if (!updFind.running && updFind.total && !updFind.error && !found) out.push(elp("upd-empty", "Nothing came back for those numbers."));
  return out;
}

/** Builds found: everything Ask and the sweep have turned up, in one list below both —
    newest incremental first, with Save as CSV and Clear results over it. Redrawn in
    place while a sweep runs. */
function updBuildsFound() {
  const box = document.createElement("div");
  box.className = "upd-found";
  box.dataset.updFound = "";
  const found = updFind.found;

  const head = document.createElement("div");
  head.className = "upd-found-head";
  const h = document.createElement("h4");
  h.className = "upd-found-title";
  h.textContent = "Builds found";
  const count = document.createElement("span");
  count.className = "upd-found-count";
  count.textContent = found.length ? String(found.length) : "";
  h.appendChild(count);

  const csv = document.createElement("button");
  csv.type = "button";
  csv.className = "ptc-btn";
  csv.textContent = "Save as CSV";
  csv.disabled = !found.length;
  csv.addEventListener("click", updFindCsv);
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "ptc-btn";
  clear.textContent = "Clear results";
  clear.disabled = updFind.running || (!found.length && !updFind.done.size && !updFind.total);
  clear.addEventListener("click", () => {
    Object.assign(updFind, { error: "", note: "", tried: 0, total: 0, skipped: 0, errors: 0, found: [], lastError: "" });
    updFind.done.clear();
    updResults.delete("build");
    renderUpdater();
  });
  const tools = document.createElement("div");
  tools.className = "upd-found-tools";
  tools.append(csv, clear);
  head.append(h, tools);
  box.appendChild(head);

  if (!found.length) {
    box.appendChild(elp("upd-empty", "Builds you ask for or sweep up appear here."));
    return box;
  }
  const big = (b) => BigInt(/^\d+$/.test(String(b.foundAt)) ? b.foundAt : 0);
  const sorted = [...found].sort((a, b) => (big(b) > big(a) ? 1 : big(b) < big(a) ? -1 : 0));
  const result = document.createElement("div");
  result.className = "updater-result";
  renderUpdaterResult({ ota: sorted }, result);
  box.appendChild(result);
  return box;
}

/** An incremental as the sweep's three parts: the last 5 digits are the suffix, the 4
    before them the middle, the rest the prefix — 52641960 0345 00520. */
function updSplitBuild(n) {
  const s = String(n || "").match(/\d{10,}/)?.[0];
  if (!s) return null;
  return { prefix: s.slice(0, -9), from: s.slice(-9, -5), suffix: s.slice(-5) };
}

/** What Find builds is about to do, in a line: how many, roughly how long, and what is
    missing for it to work. */
function updFindPlan(opts) {
  const v = opts.adv.build;
  const missing = ["device_serial", "device_type"].filter((k) => !String(v[k] ?? "").trim());
  if (missing.length) return { warn: true, text: `Type ${missing.join(" and ")} above first — Fill in from a headset puts both in.` };
  let list;
  try {
    list = updCandidates(opts.find);
  } catch (e) {
    return { warn: false, text: e.message };
  }
  const left = list.filter((n) => !updFind.done.has(n)).length;
  if (!left) return { warn: false, text: "Every number in this sweep has been tried. Clear results to try them again." };
  const rate = Math.min(12, Math.max(0.2, Number(opts.find.rate) || 2));
  const secs = Math.ceil(left / rate);
  const time = secs < 90 ? `${secs} s` : secs < 5400 ? `${Math.round(secs / 60)} min` : `${Math.floor(secs / 3600)} h ${Math.round((secs % 3600) / 60)} min`;
  const tried = list.length - left;
  return {
    warn: false,
    text: `${left.toLocaleString()} number${left === 1 ? "" : "s"} to try${tried ? ` (${tried.toLocaleString()} tried already)` : ""} — about ${time} at ${rate} a second.`,
  };
}

/** Specific build: ask for one number, or find builds over many. */
function updBuildControls(opts, body) {
  const f = opts.find;
  const field = (key, label, extra = {}) => {
    const id = `upd-find-${key}`;
    const wrap = document.createElement("div");
    wrap.className = `upd-field${extra.wide ? " upd-field--wide" : ""}`;
    const l = document.createElement("label");
    l.htmlFor = id;
    l.textContent = label;
    const i = document.createElement(extra.area ? "textarea" : "input");
    if (!extra.area) {
      i.type = "text";
      i.inputMode = extra.text ? "text" : "numeric";
    } else i.rows = 4;
    i.id = id;
    i.autocomplete = "off";
    i.spellcheck = false;
    i.value = f[key] ?? "";
    if (extra.placeholder) i.placeholder = extra.placeholder;
    i.addEventListener("input", () => editUpd((now) => (now.find[key] = extra.area ? i.value : i.value.trim())));
    if (extra.enter) i.addEventListener("keydown", (e) => e.key === "Enter" && extra.enter());
    wrap.append(l, i);
    if (extra.hint) wrap.appendChild(elp("upd-hint", extra.hint));
    return wrap;
  };
  const select = (key, label, options, extra = {}) => {
    const id = `upd-find-${key}`;
    const wrap = document.createElement("div");
    wrap.className = "upd-field";
    const l = document.createElement("label");
    l.htmlFor = id;
    l.textContent = label;
    const s = document.createElement("select");
    s.id = id;
    for (const [v, text] of options) s.add(new Option(text, v));
    s.value = options.some(([v]) => v === f[key]) ? f[key] : options[0][0];
    s.addEventListener("change", () => {
      editUpd((now) => (now.find[key] = s.value));
      if (extra.redraw) renderUpdater();
    });
    wrap.append(l, s);
    if (extra.hint) wrap.appendChild(elp("upd-hint", extra.hint));
    return wrap;
  };
  const grid = (...kids) => {
    const g = document.createElement("div");
    g.className = "upd-find-grid";
    g.append(...kids);
    return g;
  };

  const parts = document.createElement("div");
  parts.className = "upd-build-parts";

  /* Ask for one build. */
  const ask = document.createElement("div");
  ask.className = "upd-part";
  ask.append(
    elp("upd-choice-h", "Ask for a build"),
    field("build", "Build incremental", { placeholder: "e.g. 51154110129000520", enter: updAskBuild, hint: "Sent as requested_version, every path shown." }),
    updActions(updCheckButton("build", "Ask for it", updAskBuild), "")
  );
  const asked = updResults.get("build");
  if (asked?.note) ask.appendChild(elp(asked.bad ? "settings-out bad" : "upd-find-note", asked.note));

  /* Sweep for builds. */
  const find = document.createElement("div");
  find.className = "upd-part";

  /* The easy way in: a build to sweep, typed, pasted or picked from the ones found. It
     fills the parts below in place as it changes — no redraw, so nothing typed is lost. */
  const startId = "upd-find-start-from";
  const start = document.createElement("div");
  start.className = "upd-field upd-start";
  const startLabel = document.createElement("label");
  startLabel.htmlFor = startId;
  startLabel.textContent = "Sweep a build";
  const startBox = document.createElement("input");
  startBox.type = "text";
  startBox.id = startId;
  startBox.autocomplete = "off";
  startBox.spellcheck = false;
  startBox.placeholder = "Paste an incremental, e.g. 52641960034500520";
  startBox.value = f.sweepBuild ?? "";
  const startHintText = "Keeps its prefix and suffix and sweeps the 4 digits between them from 0000 to 9999.";
  const startHint = elp("upd-hint", startHintText);
  startHint.id = `${startId}-hint`;
  startBox.setAttribute("aria-describedby", startHint.id);
  startBox.addEventListener("input", () => {
    const text = startBox.value;
    const parts = updSplitBuild(text);
    editUpd((now) => {
      now.find.sweepBuild = text;
      if (parts) Object.assign(now.find, { prefix: parts.prefix, suffix: parts.suffix, from: "", to: "" });
    });
    if (parts) {
      for (const [k, v] of Object.entries({ prefix: parts.prefix, suffix: parts.suffix, from: "", to: "" })) {
        const box = find.querySelector(`#upd-find-${k}`);
        if (box) box.value = v;
      }
    }
    startHint.textContent = parts || !text.trim() ? startHintText : "That needs a build incremental in it — a number of 10 digits or more.";
  });
  startBox.addEventListener("keydown", (e) => e.key === "Enter" && updFindRun());
  start.append(startLabel, startBox, startHint);

  const sweep = grid(
    field("prefix", "Prefix", { placeholder: "e.g. 52641960", enter: updFindRun }),
    field("from", "From", { placeholder: "0000", enter: updFindRun }),
    field("to", "To", { placeholder: "9999", enter: updFindRun }),
    field("suffix", "Suffix", { placeholder: "e.g. 00520", enter: updFindRun })
  );
  const sweepHint = elp("upd-hint upd-sweep-hint", "Each number tried is the prefix, then the middle counting up from From to To as 4 digits, then the suffix — 52641960 + 0345 + 00520 is 52641960034500520. Leave From and To empty to try 0000 to 9999.");
  const how = grid(
    field("rate", "Requests a second", { placeholder: "2", hint: "Up to 12. Meta blocks a run that goes too fast." }),
    field("workers", "At once", { placeholder: "2", hint: "Up to 8. Does not raise the rate." })
  );

  const btn = document.createElement("button");
  btn.type = "button";
  btn.dataset.updFindBtn = "";
  btn.textContent = updFind.running ? "Stop" : "Find builds";
  btn.addEventListener("click", updFindRun);
  const actions = updActions(btn, "");
  const plan = elp("upd-find-plan", "");
  const showPlan = () => {
    const p = updFindPlan(loadUpd());
    plan.textContent = updFind.running ? "" : p.text;
    plan.classList.toggle("upd-find-plan--warn", p.warn);
  };
  showPlan();
  /* The whole section: the serial and device_type boxes above count too. */
  body.addEventListener("input", showPlan);

  const out = document.createElement("div");
  out.className = "upd-find-out";
  out.dataset.updFind = "";
  out.setAttribute("aria-live", "polite");
  out.append(...updFindOut());

  find.append(elp("upd-choice-h", "Sweep for builds"), start, sweep, sweepHint, how, actions, plan, out);

  parts.append(ask, find);
  body.append(parts, updBuildsFound());
}

function updAdvanced(sec, opts, body) {
  const v = opts.adv[sec];
  const heads = updHeadsets();

  /* The toolbar: fill in from a headset or from what the headset sends, or clear. */
  const tools = document.createElement("div");
  tools.className = "upd-tools";
  if (heads.length) {
    const fill = document.createElement("select");
    fill.setAttribute("aria-label", "Fill in from a headset");
    fill.add(new Option("Fill in from a headset…", ""));
    /* Yours, then shared with you, each under its own heading. */
    for (const [label, list] of [["Your headsets", heads.filter((d) => d.ownership !== "shared")], ["Shared with you", heads.filter((d) => d.ownership === "shared")]]) {
      if (!list.length) continue;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const d of list) group.appendChild(new Option(updHeadsetLabel(d), d.serial));
      fill.appendChild(group);
    }
    fill.addEventListener("change", () => {
      const d = heads.find((x) => x.serial === fill.value);
      if (!d) return;
      editUpd((now) => {
        now.adv[sec].device_serial = d.serial;
        now.adv[sec].device_type = otaTypeFor(d);
      });
      renderUpdater();
    });
    tools.appendChild(fill);
  }
  const fillDefaults = document.createElement("button");
  fillDefaults.type = "button";
  fillDefaults.className = "ptc-btn";
  fillDefaults.textContent = "Fill in what the headset sends";
  fillDefaults.addEventListener("click", () => {
    editUpd((now) => {
      for (const b of UPD_ADV[sec].boxes) if (b.fill != null && !String(now.adv[sec][b.key] ?? "").trim()) now.adv[sec][b.key] = b.fill;
      now.edited[sec] = false;
    });
    renderUpdater();
  });
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "ptc-btn";
  clear.textContent = "Clear all";
  clear.addEventListener("click", () => {
    editUpd((now) => {
      now.adv[sec] = updDefaults().adv[sec];
      now.edited[sec] = false;
    });
    delete updTokens[sec];
    renderUpdater();
  });
  tools.append(fillDefaults, clear);
  body.appendChild(tools);

  const req = document.createElement("pre");
  req.className = "upd-req";
  const reqCount = document.createElement("span");
  reqCount.className = "upd-send-count";
  let fieldsBox = null;
  let rebuild = null;

  const refresh = () => {
    const now = loadUpd();
    if (fieldsBox && !now.edited[sec]) fieldsBox.value = updBuildFields(sec, now.adv[sec]);
    const reqs = updAdvRequests(sec, now);
    req.textContent = reqs.map(updRequestText).join("\n\n");
    reqCount.textContent = reqs.length > 1 ? `${reqs.length} requests, one a serial` : "";
  };

  const groups = document.createElement("div");
  groups.className = "upd-groups";
  for (const [group, legendText] of UPD_GROUPS) {
    if (!UPD_ADV[sec].boxes.some((x) => x.group === group)) continue;
    const set = document.createElement("fieldset");
    set.className = `upd-group upd-group--${group}`;
    const legend = document.createElement("legend");
    legend.textContent = legendText;
    const grid = document.createElement("div");
    grid.className = "upd-grid";
    for (const b of UPD_ADV[sec].boxes.filter((x) => x.group === group)) {
      const id = `upd-${sec}-${b.key}`;
      const field = document.createElement("div");
      field.className = `upd-field${b.area ? " upd-field--wide" : ""}`;
      const input = document.createElement(b.area ? "textarea" : "input");
      if (!b.area) input.type = b.secret ? "password" : "text";
      else input.rows = b.fields || b.key === "selection" ? 3 : 2;
      input.id = id;
      input.spellcheck = false;
      input.autocomplete = "off";
      input.placeholder = b.placeholder ?? "not sent";
      input.value = b.secret ? updTokens[sec] || "" : b.fields ? (opts.edited[sec] ? v.fields ?? "" : updBuildFields(sec, v)) : v[b.key] ?? "";
      if (b.list) input.setAttribute("list", b.list);
      if (b.fields) fieldsBox = input;
      input.addEventListener("input", () => {
        if (b.secret) {
          updTokens[sec] = input.value;
        } else {
          editUpd((now) => {
            now.adv[sec][b.key] = input.value;
            if (b.fields) now.edited[sec] = true;
          });
          if (b.fields && rebuild) rebuild.hidden = false;
        }
        refresh();
      });
      const label = document.createElement("label");
      label.htmlFor = id;
      label.textContent = b.label;
      field.append(label, input);
      if (b.hint) {
        const hint = elp("upd-hint", b.hint);
        hint.id = `${id}-hint`;
        input.setAttribute("aria-describedby", hint.id);
        field.appendChild(hint);
      }
      grid.appendChild(field);
    }
    set.append(legend, grid);
    groups.appendChild(set);
  }
  body.appendChild(groups);
  if (sec === "build") {
    updBuildControls(opts, body);
    return;
  }

  /* What goes out, then the button that sends it. */
  const send = document.createElement("div");
  send.className = "upd-send";
  const sendHead = document.createElement("div");
  sendHead.className = "upd-send-head";
  sendHead.append(elp("upd-send-label", "Sends"), reqCount);
  rebuild = document.createElement("button");
  rebuild.type = "button";
  rebuild.className = "ptc-btn";
  rebuild.textContent = "Rebuild fields from the boxes";
  rebuild.hidden = !opts.edited[sec];
  rebuild.addEventListener("click", () => {
    editUpd((now) => (now.edited[sec] = false));
    rebuild.hidden = true;
    refresh();
  });
  const actions = updActions(updCheckButton(sec, "Send", () => updRun(sec, updAdvRequests(sec, loadUpd()))), "");
  actions.appendChild(rebuild);
  send.append(sendHead, req, actions);
  body.appendChild(send);
  refresh();
}

/** How many builds a run turned up, for its heading. */
function updRunCount(run) {
  if (run.error || !run.json) return "";
  const n = !run.json.ota ? 0 : Array.isArray(run.json.ota) ? run.json.ota.length : 1;
  return `${n || "No"} build${n === 1 ? "" : "s"}`;
}

/** Every run of a section's last check, each under the headset it was for. */
function updResultsEl(sec) {
  const wrap = document.createElement("div");
  wrap.className = "upd-results";
  const runs = updResults.get(sec)?.runs ?? [];
  if (runs.length) wrap.setAttribute("aria-live", "polite");
  for (const run of runs) {
    const block = document.createElement("div");
    block.className = "upd-run";
    if (run.label) {
      const d = deviceList.find((x) => x.serial === run.label);
      const h = document.createElement("div");
      h.className = "upd-run-head";
      h.innerHTML = `<h4 class="upd-run-model">${esc(d?.model || "Serial")}</h4><span class="upd-run-serial">${esc(updSerialText(run.label))}</span><span class="upd-run-count">${esc(updRunCount(run))}</span>`;
      block.appendChild(h);
    }
    if (run.error) {
      block.appendChild(elp("settings-out bad", run.error));
    } else {
      const result = document.createElement("div");
      result.className = "updater-result";
      renderUpdaterResult(run.json || {}, result);
      block.append(result, updRaw(run.json));
    }
    wrap.appendChild(block);
  }
  return wrap;
}

function elp(cls, text) {
  const p = document.createElement("p");
  p.className = cls;
  p.textContent = text;
  return p;
}

/** Meta's reply as it came, folded away under a result. */
function updRaw(json) {
  const d = document.createElement("details");
  d.className = "hint upd-raw";
  const s = document.createElement("summary");
  s.textContent = "Raw reply";
  const pre = document.createElement("pre");
  pre.textContent = JSON.stringify(json, null, 2);
  d.append(s, pre);
  return d;
}

/** A download link styled as the row's one action (.dl), opening in a new tab. */
function updDownload(href, label) {
  const a = document.createElement("a");
  a.className = "dl";
  a.href = href;
  a.textContent = label;
  a.target = "_blank";
  a.rel = "noopener";
  return a;
}

/** A creation_time as a date and time: Meta sends it either as unix seconds or as an
    ISO string (2026-11-10T17:33:18+0000). Both become a local date + time; anything that
    is neither is shown as it came. */
function updDate(t) {
  if (t == null || t === "") return "";
  const n = Number(t);
  const d = Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date(String(t));
  if (Number.isNaN(d.getTime())) return String(t);
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** An OTA's download size in bytes. There is no size field on the build itself; it lives
    inside extra_install_options (the file the headset fetches), as `size`, mirrored by the
    FILE_SIZE header. That value can arrive as one install option, an array of them, or the
    JSON string of either — the largest file wins. 0 when the store sends none. */
function updBytes(opts) {
  let v = opts;
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { return 0; } }
  const list = !v ? [] : Array.isArray(v) ? v : [v];
  let best = 0;
  for (const o of list) {
    if (!o || typeof o !== "object") continue;
    let n = Number(o.size);
    if (!(Number.isFinite(n) && n > 0)) {
      const h = Array.isArray(o.headers) ? o.headers.find((x) => typeof x === "string" && x.startsWith("FILE_SIZE=")) : null;
      n = h ? Number(h.slice(10)) : 0;
    }
    if (Number.isFinite(n) && n > best) best = n;
  }
  return best > 0 ? best : 0;
}

/** That download size as text: GB once it is at least a gigabyte (OS updates often are),
    MB below that; nothing when the store sends no size. */
function updSize(opts) {
  const n = updBytes(opts);
  if (n <= 0) return "";
  return n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** A build's version as people write it: the semantic version with a v in front
    (2.9.0 -> v2.9.0), else the display name (already v210), else the build number. */
function updVersion(b) {
  const sem = String(b.semantic_version ?? "").trim();
  if (sem) return /^\d/.test(sem) ? `v${sem}` : sem;
  return String(b.build_number_display_name || b.formatted_build_number || "").trim();
}

/** The ota array from an OS check: one card per build, reading Release Tag, Version,
    Incremental, Build Number and Release Channel, label over value — what tells builds apart — with
    the rest folded under Details. */
function renderUpdaterResult(json, result) {
  result.replaceChildren();
  const otas = !json.ota ? [] : Array.isArray(json.ota) ? json.ota : [json.ota];
  if (!otas.length) {
    result.appendChild(elp("empty", "No OS build offered. Meta has nothing newer for this headset with these options."));
    return;
  }
  for (const b of otas) {
    const card = document.createElement("article");
    card.className = "updater-build";

    const facts = [
      ["Release Tag", b.release_tag],
      ["Version", updVersion(b)],
      ["Incremental", b.target_version],
      ["Build Number", b.formatted_build_number],
      ["Release Channel", b.release_channel_name],
      ["Released", updDate(b.creation_time)],
      ["Size", updSize(b.extra_install_options)],
    ].filter(([, v]) => v != null && v !== "");
    const dl = document.createElement("dl");
    dl.className = "upd-facts";
    for (const [k, v] of facts) {
      const row = document.createElement("div");
      row.className = `upd-fact${k === "Incremental" || k === "Build Number" ? " upd-fact--num" : ""}`;
      const dt = document.createElement("dt");
      dt.textContent = k;
      const dd = document.createElement("dd");
      dd.textContent = String(v);
      row.append(dt, dd);
      dl.appendChild(row);
    }
    card.appendChild(dl);

    const extra = [
      ["Display name", b.build_number_display_name],
      ["Checksum", b.file_checksum],
      ["Channel id", b.release_channel_id],
      ["Controller firmware", b.controller_fw_version && typeof b.controller_fw_version === "object"
        ? Object.entries(b.controller_fw_version).map(([k, v]) => `${k} ${v}`).join(", ")
        : b.controller_fw_version],
      ["Install options", b.extra_install_options && typeof b.extra_install_options === "object"
        ? JSON.stringify(b.extra_install_options)
        : b.extra_install_options],
    ].filter(([, v]) => v != null && v !== "");
    if (extra.length) {
      const d = document.createElement("details");
      d.className = "hint";
      const s = document.createElement("summary");
      s.textContent = "Details";
      const more = document.createElement("dl");
      more.className = "upd-dl";
      for (const [k, v] of extra) {
        const dt = document.createElement("dt");
        dt.textContent = k;
        const dd = document.createElement("dd");
        dd.textContent = String(v);
        more.append(dt, dd);
      }
      d.append(s, more);
      card.appendChild(d);
    }

    if (b.download_uri) {
      const act = document.createElement("div");
      act.className = "upd-build-act";
      act.appendChild(updDownload(b.download_uri, "Download OTA"));
      card.appendChild(act);
    }
    result.appendChild(card);
  }
}

/* ---------- your devices ---------- */

function initDevices() {
  /* Get devices also asks when the account was last active, and whether each
     owned headset is on the test channel — only on this button, not when
     playtime or backups want the headsets. */
  el.devicesLoad.addEventListener("click", () => {
    loadDevices().then(loadPTCStatuses);
    loadPresence();
  });
  el.serialToggle.addEventListener("click", () => {
    showSerials = !showSerials;
    el.serialToggle.textContent = showSerials ? "Hide serials" : "Show serials";
    renderDevices();
  });
  el.devicesRows.addEventListener("click", onDeviceRowClick);
  el.devicesRows.addEventListener("keydown", onDeviceRowKey);
  el.sharedRows.addEventListener("click", onDeviceRowClick);
  el.sharedRows.addEventListener("keydown", onDeviceRowKey);
  el.devicesQ.addEventListener("input", renderDevices);
  el.devicesSort.addEventListener("change", renderDevices);
  renderDevices();
}

function loadDevices() {
  if (devicesLoading) return devicesPromise;
  devicesPromise = fetchDevices();
  return devicesPromise;
}

async function fetchDevices() {
  devicesAsked = true;
  devicesLoading = true;
  devicesNote = "";
  el.devicesLoad.disabled = true;
  el.devicesLoad.textContent = "Loading…";
  renderDevices();

  try {
    deviceList = await accountDevices();
  } catch (err) {
    deviceList = [];
    devicesNote = err.message || "Could not load your devices.";
  } finally {
    devicesLoading = false;
    el.devicesLoad.disabled = false;
    el.devicesLoad.textContent = "Get devices";
    renderDevices();
  }
}

/* ---------- purchases ----------
   The account's order history, its own screen under User. Nothing until Get
   purchases; then Load more pages it, keyed by the payment account the first
   page named. Filtered by name client-side, like the other account lists. */

function initPurchases() {
  el.purchasesLoad.addEventListener("click", fetchPurchases);
  el.purchasesMore.addEventListener("click", loadMorePurchases);
  el.purchasesShowPay.addEventListener("click", () => {
    showPayment = !showPayment;
    el.purchasesShowPay.textContent = showPayment ? "Hide payment" : "Show payment";
    renderPurchases();
  });
  el.purchasesQ.addEventListener("input", renderPurchases);
  el.purchasesRows.addEventListener("click", (e) => {
    const row = e.target.closest("[data-open-app]");
    if (row) openAppById(row.dataset.openApp);
  });
  renderPurchases();
}

async function fetchPurchases() {
  purchasesState.asked = true;
  purchasesState.loading = true;
  purchasesState.note = "";
  el.purchasesLoad.disabled = true;
  el.purchasesLoad.textContent = "Loading…";
  renderPurchases();

  try {
    const page = await purchaseHistory();
    purchasesState.orders = page.orders;
    purchasesState.accountId = page.accountId;
    /* A first page that comes back short is all there is, whatever the store's
       has_next_page says — so Load more stays hidden. */
    purchasesState.cursor = page.orders.length >= PURCHASES_PAGE ? page.cursor : null;
  } catch (err) {
    purchasesState.orders = [];
    purchasesState.cursor = null;
    purchasesState.note = err.message || "Could not load your purchases.";
  } finally {
    purchasesState.loading = false;
    el.purchasesLoad.disabled = false;
    el.purchasesLoad.textContent = "Get purchases";
    renderPurchases();
  }
}

async function loadMorePurchases() {
  if (!purchasesState.cursor || !purchasesState.accountId) return;
  el.purchasesMore.disabled = true;
  el.purchasesMore.textContent = "Loading…";
  try {
    const page = await morePurchases(purchasesState.accountId, purchasesState.cursor);
    /* De-dupe on ID, in case a page boundary repeats an order. */
    const seen = new Set(purchasesState.orders.map((o) => o.id));
    const fresh = page.orders.filter((o) => !seen.has(o.id));
    purchasesState.orders.push(...fresh);
    /* The store keeps claiming another page even on the last one, so don't
       trust its cursor alone: a short page (fewer than asked for) is the end,
       and a page that adds nothing is too. Either way drop the cursor and the
       Load more button goes with it. */
    const full = page.orders.length >= PURCHASES_PAGE;
    purchasesState.cursor = full && fresh.length ? page.cursor : null;
  } catch (err) {
    purchasesState.note = err.message || "Could not load more purchases.";
  } finally {
    el.purchasesMore.disabled = false;
    el.purchasesMore.textContent = "Load more";
    renderPurchases();
  }
}

function renderPurchases() {
  const { orders, asked, loading, note, cursor } = purchasesState;
  const q = el.purchasesQ.value.trim().toLowerCase();
  const shown = q ? orders.filter((o) => o.name.toLowerCase().includes(q)) : orders;

  /* The same name cell as every other list: art only when Settings asks for it,
     and nothing standing in for a missing picture. */
  const showArt = loadSettings().images;
  el.purchasesRows.innerHTML = shown
    .map((o) => {
      const refund =
        o.refundStatus && !/^(none|not_refunded|no_refund)/i.test(o.refundStatus)
          ? ` <span class="pill">${esc(prettyStatus(o.refundStatus))}</span>`
          : "";
      const art = showArt && o.image ? `<img class="art" src="${esc(o.image)}" alt="" loading="lazy">` : "";
      const kind = o.iapType ? ` <span class="purchase-kind">${esc(prettyStatus(o.iapType))}</span>` : "";
      const pay = o.payment == null ? "—" : showPayment ? esc(o.payment) : "••••";
      const nameCell = o.appId
        ? `<button type="button" class="linkbtn" data-open-app="${esc(o.appId)}" title="Open ${esc(
            o.name
          )}">${esc(o.name)}</button>`
        : esc(o.name);
      return `<tr>
          <td class="name">${art}${nameCell}${kind}</td>
          <td class="num">${esc(o.amount ?? "—")}</td>
          <td class="num">${o.date ? isoDay(o.date) : "—"}</td>
          <td>${esc(prettyStatus(o.status) || "—")}${refund}</td>
          <td class="purchase-pay">${pay}</td>
        </tr>`;
    })
    .join("");

  el.purchasesCount.textContent = asked && !loading
    ? note
      ? ""
      : `${bigNumber(shown.length)}${q && shown.length !== orders.length ? ` of ${bigNumber(orders.length)}` : ""} ${
          orders.length === 1 && !q ? "purchase" : "purchases"
        }`
    : "";

  el.purchasesMoreBar.hidden = !(cursor && !q);

  const empty =
    !asked
      ? "Press Get purchases to list this account's orders."
      : loading
        ? ""
        : note
          ? note
          : orders.length === 0
            ? "This account has no purchases on record."
            : shown.length === 0
              ? "Nothing matches that filter."
              : "";
  el.purchasesEmpty.hidden = !empty;
  el.purchasesEmpty.textContent = empty;
  el.purchasesEmpty.classList.toggle("warn", Boolean(note));
}

/* ---------- avatar ----------
   Nothing is fetched until Get avatar is pressed; the filter then narrows the
   settings table without asking again. */
/* The avatar's stickers: one request, on Get stickers. */
async function loadStickers() {
  el.stickerGo.disabled = true;
  el.stickerGo.textContent = "Loading…";
  el.stickerCount.textContent = "Asking the store…";
  try {
    const list = await avatarStickers();
    el.stickerGrid.innerHTML = list
      .map((x) => `<img src="${esc(x.url)}" alt="Avatar sticker ${esc(x.id)}" loading="lazy">`)
      .join("");
    el.stickerCount.textContent = list.length
      ? `${list.length} sticker${list.length === 1 ? "" : "s"}.`
      : "The store has no stickers for this avatar.";
  } catch (err) {
    el.stickerGrid.innerHTML = "";
    el.stickerCount.textContent = err.message || "Could not load the stickers.";
  }
  el.stickerGo.disabled = false;
  el.stickerGo.textContent = "Get stickers";
}

/* Every avatar on the account: one request, on Get avatars. */
async function loadAvatars() {
  el.avatarsGo.disabled = true;
  el.avatarsGo.textContent = "Loading…";
  el.avatarsCount.textContent = "Asking the store…";
  try {
    const list = await accountAvatars();
    el.avatarsGrid.innerHTML = list
      .map(
        (a) => `<figure class="avatar-card">
          ${a.body ? `<img src="${esc(a.body)}" alt="Avatar, full body" loading="lazy">` : a.face ? `<img src="${esc(a.face)}" alt="Avatar" loading="lazy">` : ""}
          <figcaption><strong>${esc(a.kind ? words(a.kind) : "Avatar")}</strong>${
            a.profiles.length ? `<span>${esc(a.profiles.join(", "))}</span>` : `<span>Not assigned</span>`
          }</figcaption>
        </figure>`
      )
      .join("");
    el.avatarsCount.textContent = `${list.length} avatar${list.length === 1 ? "" : "s"}.`;
  } catch (err) {
    el.avatarsGrid.innerHTML = "";
    el.avatarsCount.textContent = err.message || "Could not load your avatars.";
  }
  el.avatarsGo.disabled = false;
  el.avatarsGo.textContent = "Get avatars";
}

function initAvatar() {
  el.stickerGo?.addEventListener("click", loadStickers);
  el.avatarsGo?.addEventListener("click", loadAvatars);
  el.avatarLoad.addEventListener("click", fetchAvatar);
  el.avatarQ.addEventListener("input", renderAvatar);
  el.avatarRows.addEventListener("click", (e) => {
    if (e.target.closest("tr.detail")) return;
    const row = e.target.closest("tr[data-part]");
    if (row) toggleAvatarPart(row.dataset.part);
  });
  el.avatarRows.addEventListener("keydown", (e) => {
    const row = e.target.closest?.("tr[data-part]");
    if (row && e.target === row && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      toggleAvatarPart(row.dataset.part);
    }
  });
  renderAvatar();
}

function toggleAvatarPart(part) {
  if (avatarOpen.has(part)) avatarOpen.delete(part);
  else avatarOpen.add(part);
  renderAvatar();
  el.avatarRows.querySelector(`tr[data-part="${CSS.escape(part)}"]`)?.focus();
}

async function fetchAvatar() {
  avatarState.asked = true;
  avatarState.loading = true;
  avatarState.note = "";
  el.avatarLoad.disabled = true;
  el.avatarLoad.textContent = "Loading…";
  renderAvatar();
  try {
    avatarState.data = await avatarInfo();
  } catch (err) {
    avatarState.data = null;
    avatarState.note = err.message || "Could not read this account's avatar.";
  } finally {
    avatarState.loading = false;
    el.avatarLoad.disabled = false;
    el.avatarLoad.textContent = "Get avatar";
    renderAvatar();
  }
}

/* The editor's own names for the avatar's parts, where splitting the key's
   camelCase would not read as English. */
const AVATAR_NAMES = {
  facehair: "Facial hair",
  lash: "Lashes",
  lashLower: "Lower lashes",
  outfitMode: "Outfit",
  mmMode: "Mix and match",
  bot: "Bottom",
  hairFlip: "Flipped",
  parameter: "Shade",
  parameters: "Fine shape",
  editor_ui: "Editor",
};

/* "hairPColor_input" -> "Hair color", "lipStyle_input" -> "Lip style". */
function avatarName(step) {
  const s = step.replace(/_(input|geo|base)$/i, "");
  if (AVATAR_NAMES[s]) return AVATAR_NAMES[s];
  return words(
    s
      .replace(/PColor$/, " color")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .replace(/_/g, " ")
  );
}

/* A setting's key as [part, setting]. Most keys are the part then what it
   holds — "root/brows_input/hairPColor_input" is the brows' hair color. The
   editor's sliders ("root/editor_ui/nose_width") are split on the underscore so
   they sit under Nose, Face and the rest, and the root itself is the base. */
function avatarKey(key) {
  const steps = key.replace(/^root\/?/, "").split("/").filter(Boolean);
  if (!steps.length) return ["Avatar", "Base"];
  if (steps[0] === "editor_ui_enabled") return ["Editor", "Sliders"];
  if (steps[0] === "editor_ui" && steps.length === 2) {
    const [group, ...rest] = steps[1].split("_");
    if (rest.length) return [avatarName(group), avatarName(rest.join("_"))];
  }
  return [avatarName(steps[0]), steps.length > 1 ? steps.slice(1).map(avatarName).join(" › ") : "Item"];
}

/* A slider as a small bar and its value (the editor's sliders run 0 to 1), a
   switch as On/Off, and a chosen item by its ID, with the asset it comes from
   on hover. Returns HTML. */
function avatarSetting(s) {
  if (s.kind === "slider") {
    if (!Number.isFinite(s.value)) return "—";
    const pct = Math.round(Math.min(1, Math.max(0, s.value)) * 100);
    return `<span class="av-slider"><span class="rev-hist-track"><span class="rev-hist-fill" style="width:${pct}%"></span></span><span class="av-val">${esc(
      s.value.toFixed(2)
    )}</span></span>`;
  }
  if (s.kind === "switch") return s.value ? "On" : "Off";
  if (s.kind === "item") {
    return `<span class="av-val"${s.asset ? ` title="${esc(`From asset ${s.asset}`)}"` : ""}>${esc(s.value)}</span>`;
  }
  return esc(s.value || "—");
}

function renderAvatar() {
  const { data, asked, loading, note } = avatarState;
  const a = data ?? {};
  el.avatarFacts.innerHTML = data
    ? factGroups([
        [
          "Avatar",
          [
            ["Style", a.style ? words(a.style) : null],
            ["Has an avatar", yesNo(a.hasAvatar)],
            ["Can use style 2", yesNo(a.eligible)],
            ["Has to move styles", yesNo(a.migrate)],
            ["Held back for an OS update", yesNo(a.blockedForOs)],
          ],
        ],
        ["Horizon gates", (a.gates ?? []).map(([k, v]) => [esc(words(k.replace(/^enable_/, ""))), v ? "On" : "Off"])],
      ])
    : "";

  const settings = a.settings ?? [];
  const q = el.avatarQ.value.trim().toLowerCase();
  const shown = settings
    .map((s) => ({ s, k: avatarKey(s.key) }))
    .filter(({ s, k }) => !q || `${k.join(" ")} ${s.key}`.toLowerCase().includes(q));

  /* One row per part, in the order the editor lists them; a part opens to a
     table of its settings. While a filter is typed, every part it matches is
     open, so the matches are on show without a click each. */
  const parts = new Map();
  for (const r of shown) {
    if (!parts.has(r.k[0])) parts.set(r.k[0], []);
    parts.get(r.k[0]).push(r);
  }
  const detail = (rows) => `<tr class="detail"><td colspan="2"><div class="vscroll short">
      <table class="vtable plain av-table">
        <thead><tr><th>Setting</th><th>Value</th></tr></thead>
        <tbody>${rows
          .map(({ s, k }) => `<tr><td title="${esc(s.key)}">${esc(k[1])}</td><td>${avatarSetting(s)}</td></tr>`)
          .join("")}</tbody>
      </table></div></td></tr>`;
  const focused = document.activeElement?.closest?.("#avatarRows tr[data-part]")?.dataset.part;
  el.avatarRows.innerHTML = [...parts]
    .map(([part, rows]) => {
      const open = q ? true : avatarOpen.has(part);
      return `<tr class="app" tabindex="0" data-part="${esc(part)}" aria-expanded="${open}">
        <td class="name">${esc(part)}</td>
        <td>${esc(plural(rows.length, "setting"))}</td>
      </tr>${open ? detail(rows) : ""}`;
    })
    .join("");
  if (focused) el.avatarRows.querySelector(`tr[data-part="${CSS.escape(focused)}"]`)?.focus();

  const rows = shown;
  el.avatarCount.textContent = settings.length
    ? q
      ? `${rows.length} of ${plural(settings.length, "setting")}`
      : `${plural(settings.length, "setting")} across ${plural(new Set(settings.map((s) => avatarKey(s.key)[0])).size, "part")}`
    : "";

  const empty = !asked
    ? "Press Get avatar to read this account's avatar."
    : loading
      ? ""
      : note
        ? note
        : !settings.length
          ? data
            ? "The store returned no saved avatar settings."
            : ""
          : !rows.length
            ? "Nothing matches that filter."
            : "";
  el.avatarEmpty.hidden = !empty;
  el.avatarEmpty.textContent = empty;
  el.avatarEmpty.classList.toggle("warn", Boolean(note));
}

/* "REFUND_COMPLETED" -> "Refund completed". */
function prettyStatus(s) {
  if (!s) return "";
  return String(s)
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

/* One small read per owned headset, all at once. */
async function loadPTCStatuses() {
  const serials = deviceList.filter((d) => d.ownership !== "shared" && d.serial).map((d) => d.serial);
  await Promise.all(serials.map((s) => loadPTCStatus(s)));
}

async function loadPTCStatus(serial) {
  ptcStatus.set(serial, "loading");
  renderDevices();
  try {
    ptcStatus.set(serial, await devicePTCStatus(serial));
  } catch (err) {
    ptcStatus.set(serial, { error: err.message || "unknown" });
  }
  renderDevices();
}

async function loadPresence() {
  try {
    presenceState.data = await recentPresence();
    presenceState.note = "";
  } catch (err) {
    presenceState.data = null;
    presenceState.note = err.message || "Could not read when this account was last active.";
  }
  renderDevices();
}

/* When the account was last in VR, and where, as one line under the count. */
function presenceLine() {
  if (presenceState.note) return `Last active: ${presenceState.note}`;
  const p = presenceState.data;
  if (!p?.lastActive) return "";
  const when = new Date(p.lastActive * 1000).toISOString().slice(0, 16).replace("T", " ");
  const where = p.app ?? (p.destination ? words(p.destination) : null);
  const session = p.match ? ", in a match" : p.lobby ? ", in a lobby" : "";
  const party = p.party ? ` (${p.party} in the lobby)` : "";
  return `${p.current ? "Active now" : "Last active"} — ${when} UTC${where ? `, in ${where}` : ""}${session}${party}.`;
}

/* All but the last character. Enough to see a serial is there and how long it
   is, without putting the thing itself on screen. */
function maskSerial(serial) {
  const s = String(serial ?? "");
  return s.length > 1 ? "•".repeat(s.length - 1) + s.slice(-1) : s;
}

function deviceStatus(d) {
  if (!d.wipeStatus || d.wipeStatus === "NONE") return "—";
  if (d.wipeStatus === "PENDING") return "Remote wipe pending";
  return words(d.wipeStatus);
}

/** A headset's place in release order (the catalog's order); unknown ones last. */
function deviceRank(d) {
  const i = OTA_DEVICE_TYPES.indexOf(otaCatalogFor(d));
  return i < 0 ? OTA_DEVICE_TYPES.length : i;
}

function sortDevices(list, mode) {
  const byModel = (a, b) =>
    (a.model ?? "").localeCompare(b.model ?? "") || a.serial.localeCompare(b.serial);
  if (mode === "release") return [...list].sort((a, b) => deviceRank(a) - deviceRank(b) || byModel(a, b));
  return [...list].sort(mode === "modelZa" ? (a, b) => -byModel(a, b) : byModel);
}

/* `testChannel` is off for the shared table: the store refuses the switch on a
   headset the account does not own. So the column comes off those rows
   altogether rather than showing a control that cannot work — which is why
   this drops the whole cell, not just the buttons inside it. The shared table
   is three columns wide as a result, and its header matches. */
/* A headset's picture, matched from its device type first — the codename is
   stable where the display name is not — and its model name as a fallback. The
   Xbox edition of the 3S shares the 3S codename, so that one is split out by
   name. Anything unrecognised (a Go, a new headset) simply shows no picture. */
const DEVICE_IMAGES = {
  OCULUS_MONTEREY: "img/Quest1.png",
  OCULUS_SANTA_CRUZ: "img/Quest1.png",
  OCULUS_HOLLYWOOD: "img/Quest2.png",
  OCULUS_SEACLIFF: "img/QuestPro.png",
  OCULUS_EUREKA: "img/Quest3.webp",
  OCULUS_PANTHER: "img/Quest3S.png",
};
function deviceImage(d) {
  const type = (d.deviceType ?? "").toUpperCase();
  const model = (d.model ?? "").toLowerCase();
  const xbox = /xbox/.test(model);

  if (DEVICE_IMAGES[type]) {
    return type === "OCULUS_PANTHER" && xbox ? "img/Quest3SXbox.png" : DEVICE_IMAGES[type];
  }
  /* No codename match — read it off the model name. 3S before 3, so "3s" does
     not get caught by the "3" test. */
  if (xbox) return "img/Quest3SXbox.png";
  if (/quest\s*3s/.test(model)) return "img/Quest3S.png";
  if (/quest\s*3/.test(model)) return "img/Quest3.webp";
  if (/quest\s*pro/.test(model)) return "img/QuestPro.png";
  if (/quest\s*2/.test(model)) return "img/Quest2.png";
  /* Only the bare "Quest" is the original — a Go or a future headset that fell
     through every check above gets no picture rather than the wrong one. */
  if (/^(meta |oculus )?quest$/.test(model.trim())) return "img/Quest1.png";
  return null;
}

/* Each headset is a row that opens into a panel — the same move as an app row,
   so the tab reads like the rest of the site. The row carries only its model,
   serial and status; everything you can do with the headset (check for updates,
   the test channel) lives on a tab inside the panel. */
function deviceRowsHtml(list) {
  /* Pictures follow the same Settings switch as app art. */
  const art = loadSettings().images;
  return list
    .map((d) => {
      const open = devicesOpen.has(d.serial);
      const pic =
        art && deviceImage(d)
          ? `<img class="art" src="${esc(deviceImage(d))}" alt="" loading="lazy">`
          : "";
      const otaType = otaTypeFor(d);
      return `<tr class="device-row${open ? " open" : ""}" data-headset="${esc(d.serial)}" tabindex="0" role="button" aria-expanded="${open}">
      <td class="name">${pic}<span class="device-name">${esc(d.model ?? "Unknown device")}</span><span class="row-caret" aria-hidden="true"></span></td>
      <td class="num device-ota">${otaType ? esc(otaType) : "<span class=\"dash\">—</span>"}</td>
      <td class="num">${esc(showSerials ? d.serial : maskSerial(d.serial))}</td>
      <td>${esc(deviceStatus(d))}</td>
    </tr>`;
    })
    .join("");
}

/* Click or Enter/Space on a headset row toggles its panel. The panel lives in a
   sibling detail row, so a click inside it never reaches here. */
function onDeviceRowClick(e) {
  const row = e.target.closest("tr.device-row");
  if (row) toggleHeadset(row.dataset.headset);
}
function onDeviceRowKey(e) {
  const row = e.target.closest?.("tr.device-row");
  if (row && e.target === row && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    toggleHeadset(row.dataset.headset);
  }
}
function toggleHeadset(serial) {
  if (!serial) return;
  if (devicesOpen.has(serial)) devicesOpen.delete(serial);
  else devicesOpen.add(serial);
  renderDevices();
  /* The table was rebuilt, so put focus back on the row the reader toggled. */
  const sel = `tr.device-row[data-headset="${CSS.escape(serial)}"]`;
  (el.devicesRows.querySelector(sel) || el.sharedRows.querySelector(sel))?.focus();
}

/* After a table is rebuilt, drop each open serial's panel back in under its row,
   on the tab it was left on (headsetPanel reads devicesPanelTab). */
function insertHeadsetPanels(tbody, list) {
  for (const d of list) {
    if (!devicesOpen.has(d.serial)) continue;
    const row = tbody.querySelector(`tr.device-row[data-headset="${CSS.escape(d.serial)}"]`);
    if (!row) continue;
    const detail = document.createElement("tr");
    detail.className = "detail headset-detail";
    const td = document.createElement("td");
    td.colSpan = row.children.length;
    td.appendChild(headsetPanel(d));
    detail.appendChild(td);
    row.after(detail);
  }
}

/* The panel under an open headset row: the same tabbed shape as an app's panel,
   built from the device record. Overview is the headset's facts, with a way into
   the Updater screen for it; Test channel (owned headsets only) turns the public test channel
   on or off. */
function headsetPanel(device) {
  const serial = device.serial;
  const shared = device.ownership === "shared";
  const otaType = otaTypeFor(device);
  const catalog = otaCatalogFor(device);

  const tabs = [["overview", "Overview"]];
  if (!shared) tabs.push(["ptc", "Test channel"]);

  let tab = devicesPanelTab.get(serial) ?? "overview";
  if (!tabs.some(([n]) => n === tab)) tab = "overview";

  const panel = document.createElement("div");
  panel.className = "panel headset-panel";
  panel.dataset.tab = tab;

  const wipe = deviceStatus(device);
  const overview =
    factGroups([
      [
        "Headset",
        [
          ["Model", device.model],
          ["Serial", showSerials ? serial : maskSerial(serial)],
          ["Device type", device.deviceType],
          ["Update type", catalog ? catalog.type : otaType || null],
          ["Ownership", shared ? "Shared with you" : "Owned"],
        ],
      ],
      ["State", [["Remote wipe", wipe && wipe !== "—" ? wipe : null]]],
    ]) || `<p>No details for this headset.</p>`;

  const tabBar = tabs
    .map(
      ([n, label]) =>
        `<button type="button" class="companion-tab${n === tab ? " on" : ""}" data-headset-tab="${n}" role="tab" aria-selected="${n === tab}">${label}</button>`
    )
    .join("");
  const pane = (n) => `data-headset-pane="${n}"${n === tab ? "" : " hidden"}`;

  panel.innerHTML = `
    <div class="companion-tabs panel-tabs" role="tablist" aria-label="${esc(device.model || "Headset")}">${tabBar}</div>
    <div ${pane("overview")}>${overview}<div class="controls headset-upd"><button type="button" data-headset-updates>Check for updates</button></div></div>
    ${shared ? "" : `<div ${pane("ptc")} class="ptc-pane"></div>`}`;

  /* OS updates live on the Updater screen: this opens it with only this headset ticked. */
  panel.querySelector("[data-headset-updates]").addEventListener("click", () => {
    const now = loadUpd();
    now.mode = "easy";
    now.easy.serials = [serial];
    saveUpd(now);
    go("/updater");
  });
  if (!shared) fillPtcPane(panel.querySelector(".ptc-pane"), device);

  for (const b of panel.querySelectorAll("[data-headset-tab]")) {
    b.addEventListener("click", () => {
      const name = b.dataset.headsetTab;
      devicesPanelTab.set(serial, name);
      panel.dataset.tab = name;
      for (const x of panel.querySelectorAll("[data-headset-tab]")) {
        const on = x === b;
        x.classList.toggle("on", on);
        x.setAttribute("aria-selected", String(on));
      }
      for (const p of panel.querySelectorAll("[data-headset-pane]")) p.hidden = p.dataset.headsetPane !== name;
    });
  }
  return panel;
}

/* The Test channel tab: the current state, then the one switch that would
   change it — Enable on a headset that is off, Disable on one that is on. If the
   store will not say, both, so the switch still works; a headset that cannot join
   keeps its Enable, greyed out rather than hidden. */
function fillPtcPane(pane, device) {
  if (!pane) return;
  const serial = device.serial;
  const s = ptcStatus.get(serial);

  const intro =
    `<p class="hint">The public test channel (PTC) puts pre-release Quest system software on this headset. It picks the change up the next time it looks for an update.</p>`;

  if (!s || s === "loading") {
    pane.innerHTML = intro + `<p class="settings-out">Reading the test channel…</p>`;
    return;
  }

  const state = s.error ? "unknown" : !s.allowed ? "not available" : s.enabled ? "on" : "off";
  pane.innerHTML =
    intro +
    `<p class="ptc-state">Test channel: <strong>${esc(state)}</strong></p>` +
    `<div class="controls" data-ptc-actions></div>` +
    `<p class="settings-out" data-ptc-out hidden></p>`;

  const actions = pane.querySelector("[data-ptc-actions]");
  const out = pane.querySelector("[data-ptc-out]");
  const mkBtn = (on, disabled = false) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ptc-btn " + (on ? "ptc-on" : "ptc-off");
    b.textContent = on ? "Enable" : "Disable";
    if (disabled) b.disabled = true;
    else b.addEventListener("click", () => setHeadsetPtc(device, on, pane));
    return b;
  };

  if (s.error) actions.append(mkBtn(true), mkBtn(false));
  else if (!s.allowed) {
    actions.append(mkBtn(true, true));
    out.hidden = false;
    out.textContent = "This headset can't join the test channel.";
  } else actions.append(s.enabled ? mkBtn(false) : mkBtn(true));
}

/* The switch goes dead while the request is out, then loadPTCStatus re-reads the
   store and redraws — which rebuilds this pane with the new state. */
async function setHeadsetPtc(device, enable, pane) {
  const serial = device.serial;
  const out = pane.querySelector("[data-ptc-out]");
  pane.querySelectorAll(".ptc-btn").forEach((b) => (b.disabled = true));
  if (out) {
    out.hidden = false;
    out.classList.remove("bad");
    out.textContent = `${enable ? "Enabling" : "Disabling"} the test channel on ${headsetLabel(serial)}…`;
  }
  try {
    await setDevicePTC(serial, enable);
    await loadPTCStatus(serial);
    syncRelayNote();
  } catch (err) {
    if (out) {
      out.textContent = `Not changed: ${err.message}`;
      out.classList.add("bad");
    }
    pane.querySelectorAll(".ptc-btn").forEach((b) => (b.disabled = false));
  }
}

function renderDevices() {
  const q = el.devicesQ.value.trim().toLowerCase();
  const match = (d) =>
    !q || d.serial.toLowerCase().includes(q) || (d.model ?? "").toLowerCase().includes(q);
  const mode = el.devicesSort.value;

  const ownedAll = deviceList.filter((d) => d.ownership !== "shared");
  const sharedAll = deviceList.filter((d) => d.ownership === "shared");
  const owned = sortDevices(ownedAll.filter(match), mode);
  const shared = sortDevices(sharedAll.filter(match), mode);

  /* Owned — the main list. */
  el.devicesRows.innerHTML = deviceRowsHtml(owned);
  insertHeadsetPanels(el.devicesRows, owned);
  el.devicesEmpty.hidden = owned.length > 0 || devicesLoading;
  el.devicesEmpty.textContent = devicesLoading
    ? ""
    : devicesNote
      ? devicesNote
      : !devicesAsked
        ? "Press Get devices to list the headsets on this account."
        : ownedAll.length
          ? "Nothing matches."
          : "No devices found on this account.";
  el.devicesCount.textContent = devicesLoading
    ? "Asking the store…"
    : !devicesAsked || devicesNote
      ? ""
      : owned.length === ownedAll.length
        ? `${ownedAll.length} device${ownedAll.length === 1 ? "" : "s"}.`
        : `${owned.length} of ${ownedAll.length} devices.`;
  const presence = devicesLoading ? "" : presenceLine();
  el.devicesPresence.textContent = presence;
  el.devicesPresence.hidden = !presence;

  /* Shared — its own section, shown only when the account has shared devices. */
  el.sharedSection.hidden = !devicesAsked || devicesLoading || sharedAll.length === 0;
  el.sharedRows.innerHTML = deviceRowsHtml(shared);
  insertHeadsetPanels(el.sharedRows, shared);
  el.sharedCount.textContent =
    shared.length === sharedAll.length
      ? `${sharedAll.length} shared device${sharedAll.length === 1 ? "" : "s"}.`
      : `${shared.length} of ${sharedAll.length} shared devices.`;
}

/* ---------- settings ---------- */

/* One request, as a line in the log box. Newest at the bottom, capped so a long
   session cannot grow it without bound, and scrolled to keep the latest in view.
   The URL arrives with its token already stripped, in check.js. */
const LOG_MAX = 300;
function appendLog(d) {
  const line = document.createElement("div");
  const bad = Boolean(d.error) || d.status >= 400;
  line.className = bad ? "logline bad" : "logline";
  const time = new Date().toLocaleTimeString();
  const head = d.error ? `✗ ${d.error}` : `${d.status} · ${d.ms}ms`;
  line.textContent = `${time}  ${head}  ${d.url}`;
  el.logBox.append(line);
  while (el.logBox.children.length > LOG_MAX) el.logBox.firstChild.remove();
  el.logBox.scrollTop = el.logBox.scrollHeight;
}

/* ---------- Sign in with Meta, through the extension ----------
   A web page cannot read Meta's cookies, which is where the two tokens live;
   the MetaDB Sign-in extension can. Its content script runs on this site's
   pages only and talks over postMessage: "here" when it is installed, "login"
   when it opened Meta's login in a new tab, then the tokens once both are set.
   They are saved through the Settings form, exactly as if they were pasted. */
function initExtSignIn() {
  const button = document.getElementById("extSignIn");
  const refresh = document.getElementById("extRefresh");
  const out = document.getElementById("extSignInOut");
  let found = false;
  let busy = null; // the button whose request is under way
  const reset = () => {
    busy = null;
    button.disabled = refresh.disabled = false;
    syncExtSignIn();
  };
  /* While a request is out, its progress takes the place of the signed-in line. */
  const status = (text) => {
    out.textContent = text;
    out.hidden = false;
    document.getElementById("extSignedIn").hidden = true;
  };

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.origin !== location.origin || !e.data?.metadbExt) return;
    const m = e.data;
    if (m.type === "here") {
      found = true;
      button.dataset.found = "1";
      /* 1.5 and later ask the store for this page, so the relay is not needed. */
      useExtensionRelay(m.relay === true);
      out.textContent =
        "The MetaDB Sign-in extension is installed. Sign in with Meta fills in both tokens below from your Meta login." +
        (m.relay === true ? " Store requests go through the extension, not the relay." : "");
      syncExtSignIn();
      /* Only when the extension's own update check is on and found one. */
      if (m.update?.version) {
        const note = document.getElementById("extUpdate");
        const a = document.createElement("a");
        a.href = "downloads/MetaDB-extension.zip";
        a.download = "MetaDB-extension.zip";
        a.textContent = "download it";
        note.replaceChildren(
          `Version ${m.update.version} of the extension is out (you have ${m.version}) — `,
          a,
          ", unzip it over the extension's folder, and press Reload in the extension's menu."
        );
        note.hidden = false;
      }
    } else if (m.type === "login") {
      if (busy) busy.textContent = "Waiting for Meta's login…";
      status("Log in to Meta in the tab that opened. This fills in by itself once you are done.");
    } else if (m.type === "tokens" && m.token && m.acToken) {
      const was = busy;
      const same = el.token.value.trim() === m.token && el.acToken.value.trim() === m.acToken;
      el.token.value = m.token;
      el.acToken.value = m.acToken;
      /* The FRL token, when the extension minted it alongside the sign-in tokens.
         On failure the extension sends frlError — surface it so it is not a silent gap. */
      if (m.frlToken) {
        el.frlToken.value = m.frlToken;
        saveSettings({ frlToken: m.frlToken });
        if (el.tokensOut) { el.tokensOut.textContent = ""; el.tokensOut.className = "settings-out"; }
      } else if (m.frlError && el.tokensOut) {
        el.tokensOut.textContent = "FRL token not fetched — " + m.frlError;
        el.tokensOut.className = "settings-out bad";
        console.log("[MetaDB] FRL token error:", m.frlError);
      }
      el.settingsForm.requestSubmit();
      reset();
      uiNotice(
        was !== refresh
          ? "Signed in with Meta."
          : same
            ? "Tokens are already up to date."
            : "Tokens refreshed from your Meta login."
      );
    } else if (m.type === "cancelled" || m.type === "error") {
      reset();
      status(
        m.type === "cancelled"
          ? "Meta's login was closed before it finished. Press the button again to try again."
          : `The extension could not answer: ${m.message}`
      );
    }
  });
  window.postMessage({ metadbPage: true, type: "hello" }, location.origin);

  /* Asks the extension for the tokens in Meta's cookies, opening Meta's login if
     there are none. Sign in and Refresh are the same request. */
  const ask = (which, label) => {
    busy = which;
    button.disabled = refresh.disabled = true;
    which.textContent = label;
    window.postMessage({ metadbPage: true, type: "sign-in" }, location.origin);
  };

  button.addEventListener("click", () => {
    if (dgSignedIn()) {
      signOut();
      return;
    }
    if (!found) {
      go("/getapp");
      requestAnimationFrame(() => document.getElementById("getext")?.scrollIntoView());
      return;
    }
    ask(button, "Signing in…");
  });
  refresh.addEventListener("click", () => ask(refresh, "Refreshing…"));
  syncExtSignIn();
}

/** Settings' sign-in buttons on the website: Sign in with Meta, or, once both
    tokens are saved, Sign out plus Refresh tokens (when the extension is there). */
function syncExtSignIn() {
  if (IN_APP) return;
  const button = document.getElementById("extSignIn");
  if (button.disabled) return; // a request is under way and owns the labels
  const signed = dgSignedIn();
  const refresh = document.getElementById("extRefresh");
  button.textContent = signed ? "Sign out" : "Sign in with Meta";
  refresh.textContent = "Refresh tokens";
  refresh.hidden = !signed || !button.dataset.found;
  document.getElementById("extSignInOut").hidden = signed;
  document.getElementById("extSignedIn").hidden = !signed;
}

function initSettings() {
  if (IN_APP) {
    document.getElementById("appSignInField").hidden = false;
    document.getElementById("appSignIn").addEventListener("click", () => window.MetaDBApp.signIn("settings"));
    document.getElementById("appSignOut").addEventListener("click", signOut);
    syncAppSignIn();
  } else {
    initExtSignIn();
  }

  const saved = loadSettings();
  /* The built-in token is a default, not something the user typed — leave the
     box empty so it is obvious nothing personal is stored yet. */
  el.token.value = localStorage.getItem("metadb.token") ?? "";
  el.acToken.value = saved.acToken;
  el.frlToken.value = saved.frlToken || "";
  el.updToken.value = saved.upToken || "";
  el.relay.value = saved.relay;

  syncRelayNote();

  /* Updater token: minted from the FRL token and saved on its own, next to the others.
     Get updater token makes + saves one now; it is otherwise created on the first OS-update
     check (Headsets screen) and never by Save tokens. A pasted one is kept here on blur. */
  el.getUpdToken.addEventListener("click", async () => {
    const label = el.getUpdToken.textContent;
    el.getUpdToken.disabled = true;
    el.getUpdToken.textContent = "Getting…";
    report(el.updTokenOut, "Minting the updater token from your FRL token…", "");
    try {
      const t = await updaterToken();
      el.updToken.value = t;
      saveSettings({ upToken: t });
      report(el.updTokenOut, "Updater token saved.", "ok");
    } catch (e) {
      report(el.updTokenOut, e.message, "bad");
    } finally {
      el.getUpdToken.disabled = false;
      el.getUpdToken.textContent = label;
    }
  });
  el.updToken.addEventListener("change", () => saveSettings({ upToken: el.updToken.value.trim() }));

  el.settingsForm.addEventListener("submit", (e) => {
    e.preventDefault();
    try {
      saveSettings({
        token: el.token.value.trim(),
        acToken: el.acToken.value.trim(),
        frlToken: el.frlToken.value.trim(),
        relay: el.relay.value.trim(),
      });
      syncRelayNote();
      syncExtSignIn();
      say("Saved.", "ok");
    } catch (err) {
      say(err.message, "bad");
    }
  });

  /* The Save at the bottom covers the whole form, but the tokens are far enough
     up the page that they deserve their own. */
  el.saveTokens.addEventListener("click", () => {
    const token = el.token.value.trim();
    const acToken = el.acToken.value.trim();
    const frlToken = el.frlToken.value.trim();

    try {
      saveSettings({ token, acToken, frlToken });
      syncExtSignIn();
      renderAll();
      tell(
        [
          token ? "Access token saved." : "Access token cleared — using the built-in one.",
          acToken ? "Account token saved." : "No account token, so downloads stay off.",
          frlToken ? "FRL token saved." : "",
        ].filter(Boolean).join(" "),
        "ok"
      );
    } catch (err) {
      tell(err.message, "bad");
    }
  });

  /* A no-extension way to mint the FRL token: a snippet the reader runs in the
     console on auth.meta.com while signed in. The login-gated steps are same-origin
     there (the page's own cookies ride along); the token-authed graph steps go through
     this site's relay, which works from that page too. It copies the token out so it
     can be pasted into the box above. Built here so the relay URL is this site's. */
  if (el.frlSnippet) {
    const relayTemplate = (loadSettings().relay || "").trim() || (location.origin + "/api?url={url}");
    const snippet =
`(async () => {
  const R = ${JSON.stringify(relayTemplate)};
  const relay = u => R.includes("{url}") ? R.replace("{url}", encodeURIComponent(u)) : R + encodeURIComponent(u);
  const CLIENT = "FRL|512466987071624|01d4a1f7fd0682aea7ee8ae987704d63", NATIVE = "512466987071624";
  const form = o => new URLSearchParams(o);
  const graph = (url, body) => fetch(relay(url), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: form(body) }).then(r => r.json());
  if (!location.host.endsWith("auth.meta.com")) { alert("Run this on https://auth.meta.com while signed in to Meta."); return; }
  try {
    let j = await graph("https://meta.graph.meta.com/webview_tokens_query", { access_token: CLIENT });
    const etoken = j.native_sso_etoken, reqtoken = j.native_sso_token;
    const confirmUrl = "https://auth.meta.com/native_sso/confirm?" + form({ native_app_id: NATIVE, native_sso_etoken: etoken, utm_source: "skyline_splash" });
    const html = await (await fetch(confirmUrl, { credentials: "include" })).text();
    const scrape = t => { const i = html.indexOf('"' + t + '"'); if (i < 0) return null; const m = html.slice(i, i + 400).match(/"token":"([^"]+)"/); return m && m[1]; };
    const dtsg = scrape("DTSGInitialData"), lsd = scrape("LSD");
    if (!dtsg || !lsd) { alert("Not signed in to meta.com in this browser — sign in at meta.com first, then run this again."); return; }
    const jazoest = "2" + [...dtsg].reduce((s, c) => s + c.charCodeAt(0), 0);
    const bt = await (await fetch("https://auth.meta.com/api/native_sso/approved/", { method: "POST", credentials: "include", headers: { "Content-Type": "application/x-www-form-urlencoded", "x-fb-lsd": lsd }, body: form({ __a: "1", fb_dtsg: dtsg, jazoest, lsd, native_app_id: NATIVE, native_sso_etoken: etoken }) })).text();
    const blob = new URL(JSON.parse(bt.replace("for (;;);", "")).payload.uri).searchParams.get("blob");
    j = await graph("https://meta.graph.meta.com/webview_blobs_decrypt", { access_token: CLIENT, blob, request_token: reqtoken });
    j = await graph("https://meta.graph.meta.com/graphql", { doc_id: "5787825127910775", variables: JSON.stringify({ app_id: 826037204154824 }), access_token: j.access_token });
    const tkn = j.data.xfr_create_profile_token.profile_tokens[0].access_token;
    await navigator.clipboard.writeText(tkn).catch(() => {});
    console.log("FRL token (copied to clipboard):", tkn);
    alert("FRL token copied to the clipboard. Paste it into MetaDB Settings.");
  } catch (e) {
    const m = (e && e.message) || String(e);
    if (/session has been invalidated|validating access token|190/i.test(m)) alert("Your meta.com login has been invalidated (a password change, or Meta security). Sign out of meta.com and sign back in, then run this again.");
    else alert("Could not get the token: " + m);
  }
})();`;
    el.frlSnippet.textContent = snippet;
    if (el.copyFrlSnippet) {
      el.copyFrlSnippet.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(snippet);
          report(el.frlSnippetOut, "Snippet copied. Paste it into the console on auth.meta.com.", "ok");
        } catch {
          report(el.frlSnippetOut, "Couldn't copy automatically — select the snippet text and copy it by hand.", "bad");
        }
      });
    }
  }

  for (const [node, key] of [
    [el.images, "images"],
    [el.details, "details"],
    [el.devDownloads, "devDownloads"],
    [el.binDownload, "binDownload"],
    [el.obb, "obb"],
    [el.wide, "wide"],
    [el.motion, "motion"],
  ]) {
    node.checked = saved[key];
    node.addEventListener("change", () => {
      saveSettings({ [key]: node.checked });
      /* Switching the mode off while a panel is filling the window would
         otherwise leave it there with no way back. */
      if (key === "wide" && !node.checked) closeStage();
      if (key === "binDownload") syncBinRow();
      renderAll();
    });
  }
  syncBinRow();

  /* This one defaults to on, so it stores "0"/"1" rather than a boolean —
     removing the key on false would read back as the default. */
  el.store.checked = saved.store;
  el.store.addEventListener("change", () => {
    saveSettings({ store: el.store.checked ? "1" : "0" });
    renderAll();
  });

  /* Defaults to on, like the store button, so it stores "0"/"1". Lives in
     Settings with the other behaviour toggles, not on the Watchlist page. */
  el.watchAuto.checked = saved.watchAuto;
  el.watchAuto.addEventListener("change", () => {
    saveSettings({ watchAuto: el.watchAuto.checked ? "1" : "0" });
  });

  /* Shortest gap between automatic checks. A plain value save — sweepWatch reads
     it live, so nothing else needs doing on change. */
  if (el.watchThrottle) {
    el.watchThrottle.value = saved.watchThrottle;
    el.watchThrottle.addEventListener("change", () => {
      saveSettings({ watchThrottle: el.watchThrottle.value });
    });
  }

  /* Defaults to on, so it stores "0"/"1" like the toggles above. Gates only the
     pop-up — the nav badge and the card states are unaffected. */
  if (el.watchNotify) {
    el.watchNotify.checked = saved.watchNotify;
    el.watchNotify.addEventListener("change", () => {
      saveSettings({ watchNotify: el.watchNotify.checked ? "1" : "0" });
    });
  }

  /* How long a pop-up lingers; toast() reads it live when it raises one. */
  if (el.notifyLinger) {
    el.notifyLinger.value = saved.notifyLinger;
    el.notifyLinger.addEventListener("change", () => {
      saveSettings({ notifyLinger: el.notifyLinger.value });
    });
  }

  /* Fire a sample pop-up through the real notification path, so the reader can
     see exactly what a new build looks like (and check the linger setting). */
  el.notifyTest?.addEventListener("click", () => {
    toast({
      title: "Beat Saber — new build",
      body: "build 51 → 54",
      actionLabel: "View watchlist",
      onAction: () => go("/watchlist"),
    });
  });

  /* Row spacing across the lists. Applied as a class on <html> (applyDensity),
     so it takes effect at once without a redraw. */
  if (el.density) {
    el.density.value = saved.density;
    el.density.addEventListener("change", () => {
      saveSettings({ density: el.density.value });
      applyDensity();
    });
  }

  /* The watch column on the main list. Toggling it re-applies the body class and
     redraws so the column appears or disappears without a reload. */
  el.watchButtons.checked = saved.watchButtons;
  el.watchButtons.addEventListener("change", () => {
    saveSettings({ watchButtons: el.watchButtons.checked ? "1" : "0" });
    applyColumns();
    renderAll();
  });

  /* Turning it on fetches the library there and then, so the tint appears
     without waiting for the next reload; turning it off just drops the tint. */
  el.autoOwned.checked = saved.autoOwned;
  el.autoOwned.addEventListener("change", () => {
    saveSettings({ autoOwned: el.autoOwned.checked });
    if (el.autoOwned.checked && !mineAsked) autoLoadOwned();
    else renderAll();
  });

  /* The account lists an Entitlement tab shows, fetched on start rather than on
     a Get button. Switching one on fetches it there and then, if it has not
     been already; switching it off leaves what is loaded alone. */
  for (const [node, key, load, state] of [
    [el.autoDlc, "autoDlc", () => loadIaps(), iapState],
    [el.autoPlaytime, "autoPlaytime", () => loadPlaytime(), playState],
    [el.autoBackups, "autoBackups", () => loadBackups(), backupState],
  ]) {
    node.checked = saved[key];
    node.addEventListener("change", () => {
      saveSettings({ [key]: node.checked });
      if (node.checked && !state.asked) load();
    });
  }

  /* The request log. The box is only shown while logging is on; it keeps filling
     in the background either way, since check.js only emits when the setting is
     on. One listener, attached once. */
  el.log.checked = saved.log;
  el.logField.hidden = !saved.log;
  el.log.addEventListener("change", () => {
    saveSettings({ log: el.log.checked });
    el.logField.hidden = !el.log.checked;
  });
  el.logClear.addEventListener("click", () => {
    el.logBox.replaceChildren();
  });
  window.addEventListener("metadb:log", (e) => appendLog(e.detail));

  /* OCMS version picker. The dropdown is filled with the real versions the site
     has (ocmsVersions(): the pinned set and the newest one a headset has synced),
     each selectable, between "Auto" and "Custom…". Picking one forces that exact
     set; the custom fields show only while "Custom…" is picked. check.js's
     ocmsHeaders() reads the choice on its next request (the extension-relay path),
     and the headset app reads it at its next launch. */
  if (el.ocms) {
    const syncOcmsCustom = () => {
      if (el.ocmsCustom) el.ocmsCustom.hidden = el.ocms.value !== "custom";
    };
    const customOpt = el.ocms.querySelector('option[value="custom"]');
    /* version string -> its full header set, for snapshotting on pick. */
    const ocmsHeaderBy = new Map();
    const addOcmsOption = (version, source) => {
      const opt = document.createElement("option");
      opt.value = version;
      opt.textContent = source ? `${version} (${source})` : version;
      el.ocms.insertBefore(opt, customOpt);
      return opt;
    };
    ocmsVersions()
      .then((list) => {
        for (const o of list) {
          ocmsHeaderBy.set(o.version, o.headers);
          addOcmsOption(o.version, o.source);
        }
      })
      .catch(() => {})
      .finally(() => {
        /* Show the saved choice. A picked version that the list no longer offers
           (e.g. signed out now) is still re-added so the select reflects it — the
           request keeps working off the snapshot saved in ocmsPick. */
        if (saved.ocms !== "auto" && saved.ocms !== "custom" && !ocmsHeaderBy.has(saved.ocms)) {
          addOcmsOption(saved.ocms, "picked");
        }
        el.ocms.value = saved.ocms || "auto";
        syncOcmsCustom();
      });
    el.ocms.addEventListener("change", () => {
      const v = el.ocms.value;
      const patch = { ocms: v };
      /* Snapshot the chosen version's full header set so ocmsHeaders() can send it
         without a lookup. Auto/Custom don't use the snapshot. */
      if (v !== "auto" && v !== "custom" && ocmsHeaderBy.has(v)) {
        patch.ocmsPick = JSON.stringify(ocmsHeaderBy.get(v));
      }
      saveSettings(patch);
      syncOcmsCustom();
    });
    for (const [node, key] of [
      [el.ocmsVer, "ocmsVer"],
      [el.ocmsCode, "ocmsCode"],
      [el.ocmsInc, "ocmsInc"],
    ]) {
      if (!node) continue;
      node.value = saved[key];
      node.addEventListener("change", () => saveSettings({ [key]: node.value.trim() }));
    }
  }

  /* Export tokens: downloads the saved sign-in as a JSON file, so it can be kept or
     carried to another browser. It holds the tokens that sign in as you, so the status
     line says to keep it private. Current input values win over what is stored. */
  el.exportTokens?.addEventListener("click", () => {
    const s = loadSettings();
    const tokens = {
      oc_www_at: el.token.value.trim() || localStorage.getItem("metadb.token") || "",
      oc_ac_at: el.acToken.value.trim() || s.acToken || "",
      frl_token: (el.frlToken && el.frlToken.value.trim()) || s.frlToken || "",
      updater_token: (el.updToken && el.updToken.value.trim()) || s.upToken || "",
      exported: new Date().toISOString(),
    };
    if (!tokens.oc_www_at && !tokens.oc_ac_at && !tokens.frl_token && !tokens.updater_token) {
      tell("No tokens to export — sign in or paste a token first.", "bad");
      return;
    }
    try {
      const blob = new Blob([JSON.stringify(tokens, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "metadb-tokens.json";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 0);
      tell("Saved metadb-tokens.json. It holds the tokens that sign in as you — keep it private, and delete it when you are done.", "ok");
    } catch (err) {
      tell(`Could not export: ${err.message}`, "bad");
    }
  });

  /* Import tokens: reads a metadb-tokens.json (what Export tokens writes) back in, so a
     sign-in can be carried between browsers. The button opens the file picker; the hidden
     input does the reading. Only the tokens present in the file are changed; the rest stay. */
  el.importTokens?.addEventListener("click", () => el.importTokensFile?.click());
  el.importTokensFile?.addEventListener("change", async () => {
    const file = el.importTokensFile.files?.[0];
    el.importTokensFile.value = ""; // so the same file can be picked again
    if (!file) return;
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      tell("That is not a readable tokens file — expected the JSON that Export tokens saves.", "bad");
      return;
    }
    if (!data || typeof data !== "object") {
      tell("That file has no tokens in it.", "bad");
      return;
    }
    /* Accept the export's own key names, and the internal ones as a fallback. */
    const pick = (...names) => {
      for (const n of names) {
        const v = data[n];
        if (typeof v === "string" && v.trim()) return v.trim();
      }
      return null;
    };
    const found = {
      token: pick("oc_www_at", "token"),
      acToken: pick("oc_ac_at", "acToken"),
      frlToken: pick("frl_token", "frlToken"),
      upToken: pick("updater_token", "upToken"),
    };
    const patch = Object.fromEntries(Object.entries(found).filter(([, v]) => v));
    if (!Object.keys(patch).length) {
      tell("No tokens in that file — expected oc_www_at, oc_ac_at, frl_token or updater_token.", "bad");
      return;
    }
    saveSettings(patch);
    if (patch.token != null) el.token.value = patch.token;
    if (patch.acToken != null) el.acToken.value = patch.acToken;
    if (el.frlToken && patch.frlToken != null) el.frlToken.value = patch.frlToken;
    if (el.updToken && patch.upToken != null) el.updToken.value = patch.upToken;
    syncAppSignIn();
    syncExtSignIn();
    renderAll();
    const labels = { token: "access", acToken: "account", frlToken: "Meta", upToken: "updater" };
    const which = Object.keys(patch).map((k) => labels[k]).join(", ");
    const n = Object.keys(patch).length;
    tell(`Imported and saved the ${which} token${n === 1 ? "" : "s"} — you are signed in on this browser now.`, "ok");
  });

  el.clearBtn.addEventListener("click", () => {
    clearSettings();
    /* In the headset app, Reset also signs out of Meta there, and keeps the
       app's own relay — the page cannot work without it. */
    if (IN_APP) {
      window.MetaDBApp.signOut();
      saveSettings({ relay: window.MetaDBApp.relay() });
    }
    el.token.value = "";
    el.acToken.value = "";
    if (el.frlToken) el.frlToken.value = "";
    if (el.updToken) el.updToken.value = "";
    tell("", "");
    el.relay.value = IN_APP ? window.MetaDBApp.relay() : "";
    el.images.checked = false;
    el.details.checked = false;
    el.devDownloads.checked = false;
    el.autoOwned.checked = false;
    el.autoDlc.checked = false;
    el.autoPlaytime.checked = false;
    el.autoBackups.checked = false;
    el.binDownload.checked = false;
    syncBinRow();
    el.log.checked = false;
    el.logField.hidden = true;
    el.logBox.replaceChildren();
    el.store.checked = true;
    for (const box of el.cols.querySelectorAll("input")) box.checked = true;
    applyColumns();
    const fresh = loadSettings();
    el.defHmd.value = el.hmd.value = fresh.hmd;
    el.defSort.value = el.sort.value = fresh.searchSort;
    el.defBuildSort.value = fresh.buildSort;
    if (el.defView) el.defView.value = fresh.defaultView;
    /* Watchlist + notification + density controls back to their defaults too. */
    if (el.watchThrottle) el.watchThrottle.value = fresh.watchThrottle;
    if (el.watchNotify) el.watchNotify.checked = fresh.watchNotify;
    if (el.notifyLinger) el.notifyLinger.value = fresh.notifyLinger;
    if (el.density) {
      el.density.value = fresh.density;
      applyDensity();
    }
    if (el.ocms) {
      el.ocms.value = fresh.ocms;
      if (el.ocmsVer) el.ocmsVer.value = fresh.ocmsVer;
      if (el.ocmsCode) el.ocmsCode.value = fresh.ocmsCode;
      if (el.ocmsInc) el.ocmsInc.value = fresh.ocmsInc;
      if (el.ocmsCustom) el.ocmsCustom.hidden = fresh.ocms !== "custom";
    }
    syncRelayNote();
    syncExtSignIn();
    say(IN_APP ? "Cleared, and signed out of Meta." : "Cleared. Back to the built-in token and no relay.", "ok");
  });

  el.useLocal.addEventListener("click", () => {
    el.relay.value = "http://127.0.0.1:8788/?url={url}";
    saveSettings({ relay: el.relay.value });
    syncRelayNote();
    say("Set to the local relay. Start it with: node tools/serve.mjs", "ok");
  });

  el.testBtn.addEventListener("click", async () => {
    saveSettings({
      token: el.token.value.trim(),
      acToken: el.acToken.value.trim(),
      relay: el.relay.value.trim(),
    });
    el.testBtn.disabled = true;
    say("Testing…", "");

    try {
      /* Any app with an ID will do — whatever the search list has on hand. */
      const probe = listing.find((a) => a.id);
      if (!probe) throw new Error("no app to test with — search for one first");
      const latest = await checkApp(probe);
      syncRelayNote();
      say(`Works — ${probe.name} reports ${latest.version} on ${latest.channel}.`, "ok");
    } catch (err) {
      say(`Failed: ${err.message}`, "bad");
    }

    el.testBtn.disabled = false;
  });
}

/* ---------- defaults ---------- */

/* The three list pickers start wherever settings say. Each settings dropdown is
   filled from the same source as the control it governs, so they cannot drift
   apart. */
function initDefaults() {
  const saved = loadSettings();

  /* Which screen opens on the bare home page. Options are the nav screens, by
     their own labels and in nav order (Get the app excepted — it is a utility,
     not a landing place). */
  fillOptions(el.defView, [
    ...screenList(),
    ...[...el.navLinks].filter((a) => a.dataset.view === "settings").map((a) => [a.dataset.view, navLabel(a)]),
  ]);
  fillOptions(el.defHmd, HMD_TYPES.map(([v, label]) => [v, `${label} (${v})`]));
  fillOptions(el.defSort, [...el.sort.options].map((o) => [o.value, o.textContent]));
  fillOptions(
    el.defMineSort,
    [...el.mineSort.options].map((o) => [o.value, o.textContent])
  );
  fillOptions(el.defBuildSort, BUILD_SORT_LABELS);
  fillOptions(el.defTrigger, DEFAULT_APP_TRIGGERS);

  const pairs = [
    [el.defView, "defaultView", saved.defaultView, null],
    [el.defHmd, "hmd", saved.hmd, el.hmd],
    [el.defSort, "searchSort", saved.searchSort, el.sort],
    [el.defMineSort, "mineSort", saved.mineSort, el.mineSort],
    [el.defBuildSort, "buildSort", saved.buildSort, null],
    [el.defTrigger, "defaultTrigger", saved.defaultTrigger, el.defaultTrigger],
  ];

  for (const [picker, key, value, live] of pairs) {
    picker.value = value;
    if (live) live.value = value;

    picker.addEventListener("change", () => {
      saveSettings({ [key]: picker.value });
      /* Move the live control too, so the effect is visible immediately rather
         than only on the next visit. */
      if (live) {
        live.value = picker.value;
        live.dispatchEvent(new Event("change"));
      }
    });
  }
}

function fillOptions(select, entries) {
  select.replaceChildren(
    ...entries.map(([value, label]) => {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      return opt;
    })
  );
}

/* ---------- columns ---------- */

function initColumns() {
  const hidden = new Set(loadSettings().hidden);

  for (const [cls, label] of COLUMNS) {
    const wrap = document.createElement("label");
    wrap.className = "check";

    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !hidden.has(cls);

    box.addEventListener("change", () => {
      box.checked ? hidden.delete(cls) : hidden.add(cls);
      saveSettings({ hidden: [...hidden] });
      applyColumns();
    });

    wrap.append(box, document.createTextNode(` ${label}`));
    el.cols.append(wrap);
  }

  applyColumns();
}

/** Hidden columns become a class on <body>, so the CSS does the rest. */
function applyColumns() {
  const hidden = new Set(loadSettings().hidden);
  for (const [cls] of COLUMNS) {
    document.body.classList.toggle(`hide-${cls}`, hidden.has(cls));
  }
  /* The watch control is shown only when asked for AND the Watchlist screen is
     switched on — with no watchlist to add to, the + has nowhere to go. */
  const s = loadSettings();
  document.body.classList.toggle(
    "watch-on",
    s.watchButtons && !s.sectionsOff.includes("watchlist")
  );
}

/* The site may relay through its own /api, in which case there is nothing to
   set up and nothing to warn about. The banner appears only once that turns out
   not to exist here. */
function syncRelayNote() {
  el.relayNote.hidden = !needsRelay();
}

function say(text, kind) {
  report(el.settingsOut, text, kind);
}

/** Feedback for the token block, which has its own save. */
function tell(text, kind) {
  report(el.tokensOut, text, kind);
}

function report(node, text, kind) {
  node.textContent = text;
  node.className = `settings-out ${kind}`;
}

/* ---------- channels ---------- */

const channelsOf = (app) => app.channels ?? [];

/** The channel a row is summarised by: PRIMARY, else LIVE, else the first one. */
function primaryOf(app) {
  const list = channelsOf(app);
  return (
    list.find((c) => c.group === "PRIMARY") ??
    list.find((c) => c.name === "LIVE") ??
    list[0] ??
    null
  );
}

/* ---------- boot ---------- */

async function boot() {
  el.searchGo.addEventListener("click", runSearch);
  el.q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") runSearch();
  });
  /* Clearing the box empties the table rather than leaving stale results up. */
  el.q.addEventListener("input", () => {
    if (!el.q.value.trim()) runSearch();
  });
  el.hmd.addEventListener("change", () => {
    if (el.q.value.trim()) runSearch();
  });
  /* Sorting is local to what is already listed, so it never re-queries. */
  el.sort.addEventListener("change", renderAll);

  /* The result count is a preference, so it survives a reload. */
  const savedLimit = loadSettings().limit;
  if (savedLimit && [...el.limit.options].some((o) => o.value === savedLimit)) {
    el.limit.value = savedLimit;
  }

  el.limit.addEventListener("change", () => {
    saveSettings({ limit: el.limit.value });
    if (el.q.value.trim()) runSearch();
  });

  /* Arrived on a link (or reloaded): put back the search, app and tab it names. */
  if (!IN_APP || !document.documentElement.classList.contains("layout-dg")) restoreRoute();

  el.checkAll.addEventListener("click", () =>
    checkList(visible(), el.checkAll, "Check shown")
  );

  el.mineQ.addEventListener("input", renderSoon);
  el.mineSort.addEventListener("change", renderAll);
  /* One button per library: Quest, PC and expired. */
  for (const b of el.libButtons) {
    b.addEventListener("click", () => loadEntitlements(b.dataset.lib));
  }

  /* The empty start-up search, unless the link already started a real one:
     a second search would supersede it and lose the app the link opens. */
  if (!searchSeq) runSearch();

  /* With the setting on, pull the library in the background so the tint is
     ready by the time a search returns. Its own errors stay on the mine tab. */
  if (loadSettings().autoOwned) autoLoadOwned();

  /* The same for the account lists behind an app's Entitlement tab. */
  const auto = loadSettings();
  if (auto.autoDlc) loadIaps();
  if (auto.autoPlaytime) loadPlaytime();
  if (auto.autoBackups) loadBackups();
}

/** Headset picker, showing the store's codename next to each name. */
function fillHmdPicker() {
  for (const [value, label] of HMD_TYPES) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = `${label} (${value})`;
    el.hmd.append(opt);
  }
}

/* ---------- your entitlements ---------- */

/** What the account owns, filtered and sorted like the other lists. */
function mineApps() {
  const q = el.mineQ.value.trim().toLowerCase();
  return sorted(
    mineList.filter((a) => matches(a, q)),
    el.mineSort.value
  );
}

/* The libraries, each with its own query, and the words the status line uses
   for it. */
const LIBRARIES = {
  quest: {
    label: "Quest",
    asking: "Asking the store what this account owns on Quest…",
    none: "This account owns nothing on Quest that the store will list.",
    noun: "Quest entitlement",
  },
  pc: {
    label: "PC",
    asking: "Asking the store what this account owns on PC…",
    none: "This account owns nothing on PC that the store will list.",
    noun: "PC entitlement",
  },
  expired: {
    label: "expired",
    asking: "Asking the store what this account used to own…",
    none: "Nothing on this account has expired.",
    noun: "expired entitlement",
  },
};

/**
 * Ask the store what this account owns on one of its stores.
 *
 * A library is one store's worth, so a load replaces the list rather than
 * adding to it — mixing the two would leave a count nobody could account for.
 *
 * Errors are kept rather than thrown at the console: an entitlements list is
 * the one screen where "nothing here" and "the store refused" look identical,
 * and the difference is usually a missing token.
 */
async function loadEntitlements(kind) {
  if (mineLoading) return;

  mineAsked = true;
  mineKind = kind;
  mineLoading = true;
  mineNote = "";
  ownedLoading.add(kind);
  /* Only one library loads at a time, so all three wait; the pressed one says so. */
  const labels = new Map([...el.libButtons].map((b) => [b, b.textContent]));
  for (const b of el.libButtons) {
    b.disabled = true;
    if (b.dataset.lib === kind) b.textContent = "Asking…";
  }
  renderAll();

  try {
    mineList = await myEntitlements(kind);
    /* Owned-marking spans every library, so fold this one into the running set
       (an expired entitlement is not owned, so it stays out). */
    if (kind !== "expired") for (const a of mineList) ownedAcross.set(keyOf(a), a);
    /* The headset list may already be on screen, named only by package. */
    if (adbInstalled.length) resolveHeadsetApps();
  } catch (err) {
    mineList = [];
    mineNote = err.message;
  } finally {
    mineLoading = false;
    ownedLoading.delete(kind);
    for (const [b, label] of labels) {
      b.disabled = false;
      b.textContent = label;
    }
    syncRelayNote();
    renderAll();
    refreshHome();
  }
}

/* Fetch a library only to widen owned-marking — fold it into ownedAcross without
   touching the Entitlements screen (mineList/mineKind). Quiet on failure: a missing
   token already shows on the screen's own quest load. */
async function addOwnedLib(kind) {
  ownedLoading.add(kind);
  refreshHome();
  try {
    const list = await myEntitlements(kind);
    for (const a of list) ownedAcross.set(keyOf(a), a);
    renderAll();
  } catch {
  } finally {
    ownedLoading.delete(kind);
    refreshHome();
  }
}

/* The owned-apps setting on load (and when switched on): show the Quest library as
   before, then pull the PC (Rift) library in the background too, so a title owned on
   either store is marked across the site. */
async function autoLoadOwned() {
  await loadEntitlements("quest");
  await addOwnedLib("pc");
}


function pageSize() {
  return el.limit.value === "all" ? Infinity : Number(el.limit.value);
}

/* ---------- searching ---------- */

function matches(app, q) {
  if (!q) return true;
  return (
    app.name.toLowerCase().includes(q) ||
    (app.id ?? "").includes(q) ||
    (app.packageName ?? "").toLowerCase().includes(q)
  );
}

const visible = () => sorted(listing, el.sort.value);

const PACKAGE_RE = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+){2,}$/i;

/**
 * One box, four kinds of input. An ID or a store link goes straight to that app,
 * a package name is resolved first, and anything else is a store search. An
 * empty box falls back to the saved catalog so the page is never blank.
 */
async function runSearch() {
  const raw = el.q.value.trim();
  const seq = ++searchSeq;
  /* A new search is a new link; an app opened from the last one goes with it. */
  if (!restoringRoute && (routeView() || "apps") === "apps") setRoute({ q: raw, app: null, tab: null });

  if (!raw) {
    listing = [];
    listingNote = "";
    listingError = "";
    searching = false;
    el.searchGo.disabled = false;
    el.searchGo.textContent = "Search";
    renderAll();
    return;
  }

  searching = true;
  el.searchGo.disabled = true;
  el.searchGo.textContent = "Searching…";
  listingNote = "";
  listingError = "";
  renderAll();

  let found;
  let note;
  let error = "";
  try {
    const id = parseAppId(raw);
    const hmdType = el.hmd.value;

    /* Everything here comes from the store. The Meta apps screen has its own
       file and is deliberately not consulted, so a result on this screen is
       always what the store says right now. */
    if (id) {
      found = [await lookupApp(id)];
      note = "fetched by ID";
    } else if (PACKAGE_RE.test(raw)) {
      found = [await lookupByPackage(raw)];
      note = "resolved from package name";
    } else {
      found = await searchStore(raw, { limit: pageSize(), hmdType });
      note = `store search on ${hmdType}`;
    }
  } catch (err) {
    found = [];
    note = `search failed: ${err.message}`;
    error = hiddenIdMessage(err.message);
  }
  if (seq !== searchSeq) return;

  listing = found;
  listingNote = note;
  listingError = error;
  searching = false;
  el.searchGo.disabled = false;
  el.searchGo.textContent = "Search";
  renderAll();
}


/* The store's answer for an ID it will not show — "Object with ID … does not exist,
   cannot be loaded due to missing permissions…" — put plainly. Which token asked
   decides the advice: the built-in public one sees only released apps, so signing in
   may help; your own token seeing nothing means the store keeps it from you too. */
function hiddenIdMessage(message) {
  if (!/does not exist, cannot be loaded due to missing permissions/i.test(message ?? "")) return "";
  const own = !(loadSettings().token || "").includes("|");
  return own
    ? "The store won't show this ID to your account. It may be an app that isn't released to you " +
        "(in development, or on a release channel you're not on), one that was taken down, " +
        "or an ID that isn't an app at all (an add-on, a world or a person)."
    : "The store won't show this ID to the built-in public token, which only sees released apps. " +
        "It may be unreleased or on a private channel, taken down, or not an app ID. " +
        "Sign in on the Settings page: your own account may be able to see it.";
}

/* ---------- rendering ---------- */

let focusId = null;
let focusScope = null;

/* An app can be listed in both views, so open-state is keyed per table —
   expanding a row in one should not expand its twin in the other. */
const openKey = (scope, app) => `${scope}:${keyOf(app)}`;

function onHiddenScreen(node) {
  return Boolean(node.closest('section[id^="view-"]')?.hidden);
}

function buildRows(tbody, list, scope) {
  if (onHiddenScreen(tbody)) {
    staleTables.add(tbody);
    return;
  }
  staleTables.delete(tbody);

  /* An opened row is rebuilt too, so remember where each of its tables was
     scrolled to and put them back — otherwise pressing one Get button on the
     Entitlement tab sends the DLC or build list above it back to the top. */
  const scrolled = new Map();
  for (const d of tbody.querySelectorAll(":scope > tr.detail")) {
    const id = d.previousElementSibling?.dataset.id;
    if (id) scrolled.set(id, saveScrolls(d));
  }

  const out = [];
  for (const app of list) {
    out.push(appRow(app, scope));
    if (open.has(openKey(scope, app))) out.push(detailRow(app, undefined, scope));
  }
  tbody.replaceChildren(...out);

  for (const d of tbody.querySelectorAll(":scope > tr.detail")) {
    const saved = scrolled.get(d.previousElementSibling?.dataset.id);
    if (saved) restoreScrolls(d, saved);
  }

  /* Any row whose list carried no art gets its icon fetched by ID. */
  fillRowIcons(tbody);
}

/* Each scrolling table in a panel, named by the tab it sits in and the heading
   above it — the name survives a rebuild where the element does not. */
function scrollKeys(root) {
  const seen = new Map();
  return [...root.querySelectorAll(".vscroll")].map((v) => {
    let h = v.previousElementSibling;
    while (h && h.tagName !== "H3") h = h.previousElementSibling;
    const base = `${v.closest("[data-pane]")?.dataset.pane ?? ""}|${h?.textContent ?? ""}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return [`${base}|${n}`, v];
  });
}

function saveScrolls(root) {
  const out = new Map();
  for (const [key, v] of scrollKeys(root)) if (v.scrollTop) out.set(key, v.scrollTop);
  return out;
}

function restoreScrolls(root, saved) {
  for (const [key, v] of scrollKeys(root)) if (saved.has(key)) v.scrollTop = saved.get(key);
}

/* For filter boxes: one redraw once typing pauses, not one per keystroke. */
function renderSoon() {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(renderAll, 120);
}

/* The Organizations table, its empty message and its count — on its own so a
   lookup streaming in can redraw just this, not every list on the site. */
/* Draw the queued org rows a hundred a frame, in order. Stops quietly if a full
   redraw has replaced the table since it started. */
function pumpOrgRows() {
  if (orgPumping) return;
  orgPumping = true;
  const gen = orgGen;
  const step = () => {
    if (gen !== orgGen) return; // replaced by a newer redraw, which runs its own pump
    const frag = document.createDocumentFragment();
    for (const app of orgQueue.splice(0, 100)) frag.append(appRow(app, "orgs"));
    el.orgRows.append(frag);
    if (orgQueue.length) {
      requestAnimationFrame(step);
      return;
    }
    orgPumping = false;
    fillRowIcons(el.orgRows);
    const after = orgAfterDrain;
    orgAfterDrain = null;
    if (after) after();
  };
  step();
}

function renderOrgSection() {
  const orgShown = orgVisible();
  const visibleTable = !onHiddenScreen(el.orgRows);
  if (orgSkipRebuildOnce) {
    /* The streamed rows already stand in this order: leave them be. */
    orgSkipRebuildOnce = false;
  } else if (orgShown.length > 150 && visibleTable && ![...open].some((k) => k.startsWith("orgs:"))) {
    /* A long list goes in through the queue, a hundred rows a frame: the first
       hundred show at once and the page stays responsive while the rest fill in. */
    orgGen++;
    orgPumping = false;
    staleTables.delete(el.orgRows);
    el.orgRows.replaceChildren();
    orgQueue = [...orgShown];
    pumpOrgRows();
  } else {
    orgGen++;
    orgPumping = false;
    orgQueue = [];
    orgAfterDrain = null; // drawn in full right here, nothing left to tidy
    buildRows(el.orgRows, orgShown, "orgs");
  }
  /* Rows on screen in full, unless the table is on a hidden screen (left stale). */
  orgDrawn = onHiddenScreen(el.orgRows) ? -1 : orgShown.length;
  el.orgEmpty.hidden = orgShown.length > 0 || orgLoading;
  el.orgEmpty.textContent = orgLoading
    ? ""
    : orgNote
      ? orgNote
      : !orgAsked
        ? "Enter an organization ID and press List apps."
        : orgList.length
          ? "Nothing matches."
          : "No apps for that organization.";
  el.orgCount.textContent = orgLoading
    ? orgList.length
      ? `${orgList.length} apps so far — asking for more…`
      : "Asking the store…"
    : !orgAsked || orgNote
      ? ""
      : orgShown.length === orgList.length
        ? `${orgList.length} app${orgList.length === 1 ? "" : "s"}.`
        : `${orgShown.length} of ${orgList.length} apps.`;
}

function renderAll() {
  clearTimeout(renderTimer);
  refreshWatchArt([...listing, ...mineList, ...orgList]);
  /* Only tint when the setting is on; match against every owned library loaded
     (Quest and PC), not just the one the Entitlements screen is showing. */
  ownedKeys = loadSettings().autoOwned
    ? new Set(ownedAcross.keys())
    : new Set();

  const list = visible();

  const idle = !searching && !el.q.value.trim() && !listingNote;

  buildRows(el.rows, list, "main");
  el.empty.hidden = list.length > 0 || searching;
  el.empty.textContent = idle
    ? "Search the store to begin."
    : searching
      ? ""
      : listingError || "No apps matched.";
  el.empty.classList.toggle("warn", Boolean(listingError) && !searching);

  el.count.textContent = searching
    ? "Asking the store…"
    : idle
      ? ""
      : `${list.length} app${list.length === 1 ? "" : "s"}` +
        (listingNote ? ` — ${listingNote}` : "");


  const mine = mineApps();
  buildRows(el.mineRows, mine, "mine");

  /* Laid out like every other list: the subtitle stays put, the count sits
     under the controls, and a refusal is the empty message, in warn colour. */
  el.mineCount.textContent = mineStatus(mine.length);
  el.mineEmpty.hidden = mine.length > 0 || mineLoading;
  el.mineEmpty.textContent = mineNote
    ? mineNote
    : !mineAsked
      ? "Press Get Quest, Get PC or Get expired entitlements to list what this account owns."
      : mineList.length
        ? "Nothing matches."
        : LIBRARIES[mineKind].none;
  el.mineEmpty.classList.toggle("warn", Boolean(mineNote));

  renderOrgSection();

  const defaultShown = defaultVisible();
  buildRows(el.defaultRows, defaultShown, "default");
  el.defaultEmpty.hidden = defaultShown.length > 0 || defaultLoading;
  el.defaultEmpty.textContent = defaultLoading
    ? ""
    : defaultNote
      ? defaultNote
      : !defaultAsked
        ? "Pick a headset and trigger, then press Get default apps."
        : defaultList.length
          ? "Nothing matches."
          : "No default apps for that headset and trigger.";
  el.defaultCount.textContent = defaultLoading
    ? "Asking the store…"
    : !defaultAsked || defaultNote
      ? ""
      : defaultShown.length === defaultList.length
        ? `${defaultList.length} app${defaultList.length === 1 ? "" : "s"}.`
        : `${defaultShown.length} of ${defaultList.length} apps.`;

  const plusShown = plusVisible();
  const plusAll = plusState.rows;
  buildRows(el.plusRows, plusShown, "plus");
  el.plusEmpty.hidden = plusShown.length > 0 || plusState.loading;
  /* A section of only Xbox games or movies has no Quest apps — say where they are. */
  const pickOthers = el.plusPick.value && plusState.others.some((o) => o.sectionId === el.plusPick.value);
  el.plusEmpty.textContent = plusState.note
    ? plusState.note
    : !plusState.asked
      ? "Press Get Horizon+ games to list what the subscription offers right now."
      : pickOthers && !plusShown.length
        ? "This section has no Quest apps — its titles are listed below."
        : plusAll.length
          ? "Nothing matches."
          : "The store lists no Horizon+ games for this account.";
  const claimed = plusAll.filter((a) => a.claimed).length;
  /* Section by section, as the store names them: "Monthly titles 2 · Indie catalog 50". */
  const perSection = plusState.sections
    .map((s) => [s.name, plusAll.filter((a) => a.plusSections?.includes(s.id)).length + plusState.others.filter((o) => o.sectionId === s.id).length])
    .filter(([, n]) => n)
    .map(([name, n]) => `${name} ${n}`)
    .join(" · ");
  el.plusCount.textContent = plusState.loading
    ? "Asking the store…"
    : !plusAll.length && !plusState.others.length
      ? ""
      : `${plusShown.length === plusAll.length ? plural(plusAll.length, "game") : `${plusShown.length} of ${plusAll.length} games`}` +
        `${plusState.others.length ? ` and ${plural(plusState.others.length, "other title")}` : ""}` +
        ` — ${perSection}; ${claimed} on this account.`;
  renderPlusOthers();

  const storeShown = storeVisible();
  const storeAll = storeState.rows;
  buildRows(el.storeRows, storeShown, "store");
  el.storeEmpty.hidden = storeShown.length > 0 || storeState.loading;
  el.storeEmpty.textContent = storeState.note
    ? storeState.note
    : !storeState.asked
      ? "Pick a headset and press Get store to list the sections its store shows."
      : storeAll.length
        ? "Nothing matches."
        : "This section has no apps in it — it may hold banners, worlds or videos only.";
  el.storeEmpty.classList.toggle("warn", Boolean(storeState.note));
  el.storeMoreBar.hidden = !storeState.cursor || !storeAll.length;
  const section = storeState.section;
  el.storeCount.textContent = storeState.loading
    ? "Asking the store…"
    : !section || !storeAll.length
      ? storeState.front && !storeState.note
        ? `${plural(storeState.front.sections.length, "section")}` +
          `${storeState.charts.length ? ` and ${plural(storeState.charts.length, "top chart")}` : ""} on this store.`
        : ""
      : `${section.name}: ${storeShown.length === storeAll.length ? plural(storeAll.length, "app") : `${storeShown.length} of ${storeAll.length} apps`}` +
        `${storeState.cursor ? " so far" : ""}` +
        `${section.layout ? ` — shown in the store as ${section.layout.toLowerCase()}` : ""}` +
        `${section.ordered ? ", ranked" : ""}.`;

  const wishShown = wishVisible();
  const wishAll = wishState.rows;
  buildRows(el.wishRows, wishShown, "wishlist");
  el.wishEmpty.hidden = wishShown.length > 0 || wishState.loading;
  el.wishEmpty.textContent = wishState.note
    ? wishState.note
    : !wishState.asked
      ? "Press Get wishlist to list what is on your wishlist."
      : wishAll.length
        ? "Nothing matches."
        : "Your wishlist is empty.";
  el.wishEmpty.classList.toggle("warn", Boolean(wishState.note));
  el.wishMoreBar.hidden = !wishState.cursor || !wishAll.length;
  el.wishCount.textContent = wishState.loading
    ? "Asking the store…"
    : !wishAll.length
      ? ""
      : `${wishShown.length === wishAll.length ? plural(wishAll.length, "app") : `${wishShown.length} of ${wishAll.length} apps`}` +
        `${wishState.cursor ? " so far" : ""} on your wishlist.`;

  /* Opening a headset row calls this, not renderHeadset, so it redraws here. */
  buildAdbRows();

  if (focusId) {
    (focusScope ?? el.rows).querySelector(`tr.app[data-id="${focusId}"]`)?.focus();
    focusId = null;
    focusScope = null;
  }
}

/** The line under the Your entitlements heading: progress, refusal, or count. */
function mineStatus(shown) {
  if (mineLoading) {
    return LIBRARIES[mineKind].asking;
  }
  if (mineNote || !mineAsked) return "";
  const total = mineList.length;
  const word = `${LIBRARIES[mineKind].noun}${total === 1 ? "" : "s"}`;
  return shown === total
    ? `${total} ${word}.`
    : `${shown} of ${total} ${word}.`;
}

function appRow(app, scope) {
  const key = openKey(scope, app);

  /* Once a check has run, the row shows what the store is publishing rather than
     what was stored — otherwise a row flagged as out of date would keep showing
     the old version next to the notice saying so. */
  const found = results.get(keyOf(app))?.latest;
  const channels = found?.channels?.length ? found.channels : channelsOf(app);
  /* An entitlement arrives knowing the build the account may install, which is
     worth showing before anyone presses Check. A check still wins. */
  const primary = found ?? primaryOf(app) ?? app.latest ?? null;
  const extra = Math.max(0, channels.length - 1);
  const showArt = loadSettings().images;

  /* Flag rows for apps already on the account — but not in the library itself,
     where every row is owned and the tint would say nothing. */
  const isOwned = scope !== "mine" && ownedKeys.has(keyOf(app));

  const tr = document.createElement("tr");
  tr.className = isOwned ? "app owned" : "app";
  tr.dataset.id = keyOf(app);
  tr.tabIndex = 0;
  tr.setAttribute("aria-expanded", String(open.has(key)));
  tr.innerHTML = `
    <td class="name">${watchToggle(app)}${rowArt(app, showArt)}${esc(app.name)}</td>
    <td class="c-dev">${esc(deviceName(app.platform) ?? "—")}</td>
    <td class="chan c-chan">${esc(
      /* Nothing known until a check runs — the same dash every other unknown
         cell gets, rather than a label that reads as "never released" on apps
         that are live. A check that finds no channel says "unreleased". */
      primary?.name ?? primary?.channel ?? "—"
    )}${
      extra ? ` <span class="more-chan">+${extra}</span>` : ""
    }</td>
    <td class="num c-price">${app.price ? esc(app.price) : "—"}</td>
    <td class="num c-ver"><span class="clip" title="${esc(primary?.version ?? "")}">${esc(
      primary?.version ?? "—"
    )}</span></td>
    <td class="num c-build">${primary?.versionCode ?? "—"}</td>
    <td class="num c-date">${primary?.releasedAt ?? app.releasedAt ?? "—"}</td>
    ${app.owned ? ownedCells(app) : ""}
    ${devCell(app)}`;

  /* Only this row's panel changes, so only it is added or taken away — redrawing
     every list to open one panel cost ~20ms a click on a long library. The
     focus never leaves the row this way, so there is nothing to put back. */
  const toggle = (e) => {
    const row = e.currentTarget;
    const next = row.nextElementSibling;
    const panel = next?.classList.contains("detail") ? next : null;
    if (open.has(key)) {
      open.delete(key);
      panel?.remove();
    } else {
      open.add(key);
      if (!panel) row.after(detailRow(app, undefined, scope));
    }
    row.setAttribute("aria-expanded", String(open.has(key)));
    /* On Apps and games the link follows the app last opened. */
    if (scope === "main" && app.id) {
      const tab = layoutState.panelTabs.get(key);
      setRoute(open.has(key) ? { app: app.id, tab: tab === "store" ? null : tab } : { app: null, tab: null });
    }
  };

  tr.addEventListener("click", toggle);
  tr.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggle(e);
    }
  });

  /* The watch control carries the add/remove itself and must not also open the
     row, so it stops the click here before it reaches the row toggle. */
  const wbtn = tr.querySelector("[data-watch-toggle]");
  if (wbtn) {
    wbtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleWatch(app);
      const on = isWatched(app);
      wbtn.classList.toggle("is-on", on);
      wbtn.setAttribute("aria-pressed", String(on));
      wbtn.title = `${on ? "Remove from" : "Add to"} your watchlist`;
      updateWatchBadge();
      if (!el.viewWatchlist.hidden) renderWatch();
    });
  }

  return tr;
}

/** SHOUTY_CONSTANT -> "Shouty constant". */
const words = (s) =>
  String(s).toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/**
 * How the entitlement was come by.
 *
 * The store reports an ordinary purchase as UNKNOWN, which reads like a fault
 * rather than the commonest case there is, so it is named after where it came
 * from. The rest say what they mean once they are out of shouting case.
 */
const grantLabel = (grant) =>
  !grant || grant === "UNKNOWN" ? "Store" : words(grant);

/* The three columns only a library row has: when it was last opened, whether
   the entitlement is permanent or a lease, and where it came from. */
function ownedCells(app) {
  const played = app.lastUsed
    ? new Date(app.lastUsed * 1000).toISOString().slice(0, 10)
    : "—";

  return `
    <td class="num c-used">${played}</td>
    <td class="c-state">${esc(app.state ? words(app.state) : "—")}</td>
    <td class="c-grant">${esc(grantLabel(app.grant))}</td>
    <td class="num c-dlc">${esc(dlcCount(app))}</td>`;
}

/* The DLC column: how many purchases the account owns inside the app. */
function dlcCount(app) {
  if (mineKind !== "quest" || app.platform === "PC") return "—";
  /* Blank until Get DLC has been pressed in an opened app; nothing is fetched
     for the column on its own. */
  if (!iapState.asked) return "";
  if (iapState.loading) return "…";
  return String(iapState.byApp.get(app.id)?.length || "—");
}

/**
 * Whether an unreleased build sits ahead of everything on a channel.
 * Blank until the app has been checked — there is nothing to compare yet.
 */
function devCell(app) {
  const latest = results.get(keyOf(app))?.latest;
  if (!latest?.newest) return `<td class="num c-devb muted-cell">—</td>`;

  /* The bar is the newest build on any channel, not just LIVE — an internal
     channel still counts as released. Anything above that line has not been put
     on a channel at all, which is what makes it a dev build. */
  const channelTop = Math.max(
    Number(latest.versionCode) || 0,
    ...(latest.channels ?? []).map((c) => Number(c.versionCode) || 0)
  );

  const dev =
    Number(latest.newest.versionCode) > channelTop ? latest.newest : null;

  if (!dev) return `<td class="num c-devb muted-cell">no</td>`;

  /* Internal builds often reuse the public version string and differ only by
     build number, so showing the version again would look like a repeat. */
  const label =
    String(dev.version) === String(latest.version)
      ? `build ${dev.versionCode}`
      : dev.version;

  const title =
    `${dev.version} (build ${dev.versionCode}), uploaded ${dev.releasedAt ?? "?"}, ` +
    `on no channel`;

  return `<td class="num c-devb"><span class="clip dev-ahead" title="${esc(
    title
  )}">${esc(label)}</span></td>`;
}

/**
 * One app's panel, built the same either way.
 *
 * The row keeps its own copy and the expanded view builds another into the
 * overlay, so opening the big view takes nothing away from what is underneath
 * — which is what stopped it flickering as the row emptied itself.
 */
function appPanel(app, { staged = false, scope = null } = {}) {
  if (!staged) pushRecent(app);
  const found = results.get(keyOf(app));
  const list = found?.latest?.channels?.length
    ? found.latest.channels
    : channelsOf(app);

  /* Filled in by a check, alongside the build history. */
  const listed = (app.id && listings.get(app.id)) || null;
  const store = listed?.data ?? null;

  const L = found?.latest;

  const newest = L?.newest
    ? [
        ["Newest build", `${L.newest.version} (build ${L.newest.versionCode})`],
        [
          "Uploaded",
          `${L.newest.releasedAt} — ${
            L.newest.channels.length ? L.newest.channels.join(", ") : "no channel"
          }`,
        ],
      ]
    : [];

  const groups = [
    [
      "App",
      [
        ["App ID", app.id],
        /* The organization comes back with the store listing, so it fills in
           once the app has been checked. */
        ["Organization", store?.orgId],
        ["Package", app.packageName],
        ["Device", deviceName(app.platform)],
        ["Price", app.price],
      ],
    ],
    [
      "Builds",
      L
        ? [
            ["Latest release", `${L.version} (build ${L.versionCode})`],
            ["Released", `${L.releasedAt} on ${L.channel}`],
            ...newest,
            ["On record", L.total],
          ]
        : [],
    ],
    [
      "Listing",
      store
        ? [
            ["Category", store.category],
            ["Genres", commas(store.genres)],
            ["Game modes", commas(store.modes)],
            [
              "Rating",
              store.ratingCount
                ? `${store.rating} — ${store.ratingCount} ratings`
                : store.rating,
            ],
            ["On the store", store.released],
            ["In-app ads", store.hasAds ? "yes" : null],
          ]
        : [],
    ],
    [
      "Supports",
      store
        ? [
            ["Player modes", commas(store.playerModes)],
            ["Controllers", commas(store.controllers)],
            ["Platforms", commas(store.platforms)],
            ["Languages", commas(store.languages)],
            ["Internet", store.internet],
            ["Comfort", store.comfort],
          ]
        : [],
    ],
    [
      "Traits",
      traitRows(app),
    ],
    [
      "Destinations",
      (traitInfo.get(app.id)?.dest ?? []).map((d) => [esc(d.name), d.capacity ? `Up to ${d.capacity} in a group` : "—"]),
    ],
    [
      "Included in",
      (traitInfo.get(app.id)?.bundles ?? []).map((b) => [esc(b.name), b.price || "—"]),
    ],
    [
      "More like this",
      (traitInfo.get(app.id)?.related ?? []).map((r) => [esc(r.name), [r.price, r.owned ? "owned" : null].filter(Boolean).join(" · ") || "—"]),
    ],
    [
      "Published by",
      store
        ? [
            ["Publisher", store.publisher],
            /* Only its own line when it is not just the publisher again. */
            ["Developer", store.developer === store.publisher ? null : store.developer],
            ["Installs at", store.installSize],
          ]
        : [],
    ],
  ];

  const opts = loadSettings();

  /* meta.com keeps each store under its own path: Rift apps under pcvr/ and Go
     apps under go/. A Rift app sent to the Quest path is a page that never
     renders. */
  const storePath = app.platform === "PC" ? "pcvr/" : /3DOF|^ANDROID$/.test(app.platform ?? "") ? "go/" : "";
  const storeLink =
    app.id && opts.store
      ? `<a href="https://www.meta.com/experiences/${storePath}${app.id}/" target="_blank"
           rel="noopener">Open in store</a>`
      : "";

  const actions = app.id
    ? `<button type="button" data-check="1">Check this app</button>${
        /* Binary info reads Android builds only; a Rift app has nothing to show. */
        opts.details && app.platform !== "PC"
          ? `<button type="button" data-info="1">Latest Binary Info</button>`
          : ""
      }${
        /* Shown on every free app that carries an offer. The store refuses a
           claim on anything priced, so the button only appears where it can
           actually succeed — and not on the Entitlements screen, where every
           app is one the account already has. */
        app.free && app.offerId && scope !== "mine"
          ? `<button type="button" data-claim="1">Get entitlement</button>`
          : ""
      }${storeLink}`
    : `<button type="button" data-resolve="1">Find store ID</button>`;

  /* The channel this account is on, when a single check asked. Named by the
     account's own channel list, which can include one the history never
     shows (a private beta with no build of its own yet). */
  const mineCh = app.id ? myChannels.get(app.id) : null;
  const onChannel = mineCh?.current
    ? mineCh.channels.find((c) => c.id === mineCh.current)?.name ?? null
    : null;
  const onLine = onChannel
    ? `<p class="hint">This account is on <strong>${esc(onChannel)}</strong>.</p>`
    : "";

  const channelTable = list.length
    ? `<h3>Channels</h3>${onLine}
       <div class="vscroll short">
         <table class="vtable plain">
           <thead>
             <tr><th>Channel</th><th>Version</th><th>Build</th><th>Date</th></tr>
           </thead>
           <tbody>
             ${list
               .map(
                 (c) => `<tr>
                   <td>${esc(c.name)}</td>
                   <td>${esc(c.version ?? "—")}</td>
                   <td>${c.versionCode ?? "—"}</td>
                   <td>${c.releasedAt ?? "—"}</td>
                 </tr>`
               )
               .join("")}
           </tbody>
         </table>
       </div>`
    : `<p>${
        !app.id
          ? "No store ID to check against."
          : found
            ? "No published channel."
            : "Not checked yet — press Check this app for its channels and builds."
      }</p>`;

  /* Draft/in-review builds a developer has staged, when the token can see them.
     Its own short table under the channels, since it is the same kind of data
     — one row per revision — just from the submission side rather than live.
     Only in the staged view: it is developer-side detail, and a wide table in
     the inline row crowds the two halves out of their grid. It rides along on
     the build-history reply, so it is only here once a check has run. */
  const revs = staged ? L?.revisions ?? [] : [];
  const revisionTable = revs.length
    ? `<div class="revisions">
         <h3>Revisions</h3>
         <div class="vscroll short">
           <table class="vtable plain">
             <thead>
               <tr><th>Status</th><th>Created</th><th class="rev-subs">Submissions</th><th>ID</th></tr>
             </thead>
             <tbody>
               ${revs
                 .map((r) => {
                   const can = r.id && extraOn("submissions");
                   return `<tr${can ? ` class="rev-row" data-rev="${esc(r.id)}" tabindex="0" aria-expanded="${revOpen.has(r.id)}"` : ""}>
                     <td>${esc(r.status ?? "—")}</td>
                     <td>${esc(r.created ?? "—")}</td>
                     <td class="rev-subs">${r.submissions}</td>
                     <td class="bid">${esc(r.id ?? "—")}</td>
                   </tr>${can && revOpen.has(r.id) ? revDetailRow(r.id) : ""}`;
                 })
                 .join("")}
             </tbody>
           </table>
         </div>
       </div>`
    : "";

  const panel = document.createElement("div");
  panel.className = "panel";

  /* Two halves either way. Stacked they read as one panel, as they always did;
     in the overlay they become the two columns — what the app is on the left,
     what the store holds for it on the right. */
  /* The panel's parts, grouped into Store, Builds and Entitlement tabs. Every
     app opens on Store, and comes back on whichever tab it was left on. */
  const tabKey = `${staged ? "stage" : scope}:${keyOf(app)}`;
  /* Panels the reader turned off in the setup guide are not drawn and never
     fetched; a deep link to one falls back to Store. */
  const panelsOff = loadSettings().panelsOff;
  const panelOn = (n) => !panelsOff.includes(n);
  let tab = layoutState.panelTabs.get(tabKey) ?? "store";
  if (!panelOn(tab)) tab = "store";
  if (tab === "mine") setTimeout(() => wantYourCopy());

  const storeFacts = `${factGroups(groups)}${
    listed?.error ? `<p class="warn">No store listing: ${esc(listed.error)}</p>` : ""
  }`;
  const channelBlock = revisionTable
    ? `<div class="chan-rev"><div class="chans-col">${channelTable}</div>${revisionTable}</div>`
    : channelTable;
  const pane = (name) => `data-pane="${name}"${tab === name ? "" : " hidden"}`;
  const tabButton = (name, label) =>
    `<button type="button" class="companion-tab${tab === name ? " on" : ""}" data-panel-tab="${name}"
       role="tab" aria-selected="${tab === name}">${label}</button>`;

  /* The app's actions — check, manifest, claim, store link — sit under the
     tabs and serve Store and Builds alike. The Reviews, Posts, Add-ons, Achievements,
     Leaderboards and Entitlement tabs stand on their own — their own Get button fetches them — so the shared
     actions step aside on those. */
  const actionsHidden = ["mine", "reviews", "posts", "addons", "achievements", "leaderboards", "cloud"].includes(tab);
  const sharedActions = `<div data-app-actions${actionsHidden ? " hidden" : ""}>
         ${actions ? `<div class="actions">${actions}</div>` : ""}
         <div class="claim-out"></div>
         <div class="resolve-out"></div>
         <div class="info-out"></div>
       </div>`;

  const main = `<div class="companion-tabs panel-tabs" role="tablist" aria-label="${esc(app.name)}">
         ${tabButton("store", "Store")}${tabButton("builds", "Builds")}${panelOn("reviews") ? tabButton("reviews", "Reviews") : ""}${panelOn("posts") ? tabButton("posts", "Posts") : ""}${panelOn("addons") ? tabButton("addons", "Add-ons") : ""}${panelOn("achievements") ? tabButton("achievements", "Achievements") : ""}${panelOn("leaderboards") ? tabButton("leaderboards", "Leaderboards") : ""}${panelOn("cloud") ? tabButton("cloud", "Cloud") : ""}${tabButton("mine", "Entitlement")}
       </div>
       ${sharedActions}
       <div ${pane("store")}>${storeFacts || "<p>Not checked yet — the listing arrives with Check this app.</p>"}</div>
       <div ${pane("builds")}>${channelBlock}${
         app.id && app.platform !== "PC"
           ? `<div class="relnotes"><div class="controls"><button type="button" data-relnotes-get>Release notes</button></div><div class="relnotes-out"></div></div>`
           : ""
       }<div class="versions-out"></div></div>
       ${panelOn("reviews") ? `<div ${pane("reviews")} class="reviews-pane">${reviewsPaneHtml(app)}</div>` : ""}
       ${panelOn("posts") ? `<div ${pane("posts")} class="posts-pane">${postsPaneHtml(app)}</div>` : ""}
       ${panelOn("addons") ? `<div ${pane("addons")} class="addons-pane">${addonsPaneHtml(app)}</div>` : ""}
       ${panelOn("achievements") ? `<div ${pane("achievements")} class="ach-pane">${achPaneHtml(app)}</div>` : ""}
       ${panelOn("leaderboards") ? `<div ${pane("leaderboards")} class="lb-pane">${lbPaneHtml(app)}</div>` : ""}
       ${panelOn("cloud") ? `<div ${pane("cloud")} class="cloud-pane">${cloudPaneHtml(app)}</div>` : ""}
       <div ${pane("mine")}>${yourCopy(app)}</div>`;

  /* Which tab is showing, for the stylesheet: Latest Binary Info belongs to
     the Builds tab and steps aside on Store. */
  panel.dataset.tab = tab;

  panel.innerHTML = `
    ${
      opts.wide
        ? `<button type="button" class="stage-btn" data-stage>${
            staged ? "Close" : "Expand"
          }</button>`
        : ""
    }
    ${staged ? `<h3 class="stage-title">${esc(app.name)}</h3>` : ""}
    <div class="panel__side">
      ${
        /* Cover art is cover art wherever it appears: with app art turned off,
           no image is fetched from Meta's CDN here either — and the rest of the
           store's pictures are not offered, since fetching them is the whole
           point of the button. */
        staged && opts.images && (appArt(app) || app.id)
          ? `<div class="artbox">
               ${appArt(app) ? `<img class="panel__art" src="${esc(appArt(app))}" alt="">` : ""}
               ${
                 app.id
                   ? `<button type="button" data-images="1">Show more images</button>
                      <div class="images-out"></div>`
                   : ""
               }
             </div>`
          : ""
      }
      ${note(found)}
    </div>
    <div class="panel__main">
      ${main}
    </div>`;

  /* Switching tabs shows the other pane in place; the choice is kept so the
     panel comes back on it after a redraw. */
  for (const b of panel.querySelectorAll("[data-panel-tab]")) {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const name = b.dataset.panelTab;
      layoutState.panelTabs.set(tabKey, name);
      if (scope === "main" && app.id) setRoute({ app: app.id, tab: name === "store" ? null : name });
      for (const x of panel.querySelectorAll("[data-panel-tab]")) {
        const on = x === b;
        x.classList.toggle("on", on);
        x.setAttribute("aria-selected", String(on));
      }
      for (const p of panel.querySelectorAll("[data-pane]")) p.hidden = p.dataset.pane !== name;
      panel.dataset.tab = name;
      const shared = panel.querySelector("[data-app-actions]");
      if (shared) shared.hidden = ["mine", "reviews", "posts", "addons", "achievements", "leaderboards", "cloud"].includes(name);
      if (name === "mine") wantYourCopy();
    });
  }

  /* The Entitlement tab's Get buttons. */
  for (const b of panel.querySelectorAll("[data-load]")) {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      b.disabled = true;
      b.textContent = "Loading…";
      loadForApp(app, b.dataset.load);
    });
  }

  panel.querySelector("[data-stage]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleStage(app, scope);
  });

  panel.querySelector("[data-check]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    checkOne(app, { channel: true });
  });

  panel.querySelector("[data-images]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    showImages(app, e.currentTarget, panel.querySelector(".images-out"));
  });

  panel.querySelector("[data-claim]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    claimOne(app, panel.querySelector(".claim-out"), e.currentTarget);
  });

  panel.querySelector("[data-resolve]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    resolveId(app, panel.querySelector(".resolve-out"), e.currentTarget);
  });


  const infoBtn = panel.querySelector("[data-info]");
  if (infoBtn) {
    const infoOut = panel.querySelector(".info-out");
    syncInfoButton(infoBtn, app);

    infoBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleAppInfo(app, infoOut, infoBtn);
    });

    if (infoOpen.has(app.id) && infoCache.has(app.id)) {
      drawAppInfo(infoOut, infoCache.get(app.id));
    }
  }

  if (app.onHeadset || (IN_APP && !isRift(app))) {
    panel.querySelector(".versions-out")?.addEventListener("click", (e) => {
      const button = e.target.closest("[data-install-build]");
      if (!button) return;
      e.stopPropagation();
      installBuild(app, button.dataset, button);
    });
  }

  /* Rift builds carry their download in JS rather than a plain link, so the
     store panels need a handler too — Quest APKs stay ordinary anchors. */
  if (isRift(app)) {
    panel.querySelector(".versions-out")?.addEventListener("click", (e) => {
      const button = e.target.closest("[data-rift-build]");
      if (!button) return;
      e.stopPropagation();
      downloadRiftBuild(app, button.dataset, button);
    });
  }

  /* Checking an app returns its whole build history, so the list appears on its
     own once a check has run — there is nothing separate to press. */
  if (versionCache.has(app.id)) {
    drawVersions(
      panel.querySelector(".versions-out"),
      versionCache.get(app.id),
      VERSION_PAGE,
      undefined,
      false,
      app
    );
  }

  const reviewsPane = panel.querySelector('[data-pane="reviews"]');
  if (reviewsPane) wireReviews(app, reviewsPane);


  const addonsPane = panel.querySelector('[data-pane="addons"]');
  if (addonsPane) wireAddons(app, addonsPane);

  const achPane = panel.querySelector('[data-pane="achievements"]');
  if (achPane) wireAch(app, achPane);

  for (const b of panel.querySelectorAll("[data-backup-detail]")) {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleBackupDetail(b.dataset.backupDetail);
    });
  }

  const lbPane = panel.querySelector('[data-pane="leaderboards"]');
  if (lbPane) wireLb(app, lbPane);

  const postsPane = panel.querySelector('[data-pane="posts"]');
  if (postsPane) wirePosts(app, postsPane);

  const relnotesOut = panel.querySelector(".relnotes-out");
  if (relnotesOut) {
    panel.querySelector("[data-relnotes-get]")?.addEventListener("click", (e) => {
      e.stopPropagation();
      loadRelNotes(app, relnotesOut, e.currentTarget);
    });
    /* Come back filled after a redraw if already fetched. */
    if (relNotesCache.has(app.id)) {
      drawRelNotes(relnotesOut, relNotesCache.get(app.id));
      const b = panel.querySelector("[data-relnotes-get]");
      if (b) b.hidden = true;
    }
  }

  return panel;
}

/* The per-version changelog, under the build history on the Builds tab. */
async function loadRelNotes(app, out, button) {
  button.disabled = true;
  button.textContent = "Loading…";
  try {
    const map = await releaseNotes(app.id);
    relNotesCache.set(app.id, map);
    if (redrawnMeanwhile(app, out)) return;
    drawRelNotes(out, map);
    button.hidden = true;
  } catch (err) {
    button.disabled = false;
    button.textContent = "Release notes";
    paneError(out, "relnotes-error", `Could not load release notes: ${err.message}`);
  }
}

function drawRelNotes(out, map) {
  if (!map.size) {
    out.innerHTML = `<p class="hint">The store has no release notes for this app.</p>`;
    return;
  }
  /* Newest versionCode first. */
  const rows = [...map.entries()]
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(
      ([code, { version, notes }]) => `<div class="relnote">
        <div class="relnote-ver">${esc(version ?? code)} <span class="relnote-code">build ${esc(code)}</span></div>
        <div class="relnote-body">${esc(notes)}</div>
      </div>`
    )
    .join("");
  out.innerHTML = `<h3>Release notes</h3><div class="relnote-list">${rows}</div>`;
}

/** The expanded row under an app: its panel, in a cell wide enough to hold it. */
function detailRow(app, span, scope = null) {
  const tr = document.createElement("tr");
  tr.className = "detail";

  const td = document.createElement("td");
  td.colSpan = span ?? ROW_SPAN[scope] ?? (app.owned ? 11 : 8);
  td.append(appPanel(app, { scope }));

  tr.append(td);
  return tr;
}

/* ---------- app reviews ----------
   The store's own ratings and written reviews, on their own tab. Like the
   Entitlement tab's lists, nothing is fetched until the Get button is pressed;
   once it is, the result is cached so the tab comes back filled after a redraw.
   The tab is about the app, so the shared actions stay put, as on Store and
   Builds. */

const REVIEW_PAGE = 15;

/** Five stars with the first `score` of them filled. */
function reviewStars(score) {
  const n = Math.round(Number(score) || 0);
  let out = "";
  for (let i = 1; i <= 5; i++) {
    out += `<span class="${i <= n ? "" : "off"}">★</span>`;
  }
  return `<span class="rev-stars" role="img" aria-label="${n} out of 5 stars">${out}</span>`;
}

/** The pane's contents: cached reviews if the tab has run, else the Get button. */
function reviewsPaneHtml(app) {
  if (!app.id) return `<p>No store ID to read reviews against.</p>`;
  const c = reviewCache.get(app.id);
  if (c) return renderReviews(c);
  return `<div class="controls"><button type="button" data-reviews-get>Get reviews</button></div>
       <p class="hint">The store's star ratings and written reviews for this app.</p>`;
}

/** The whole pane from a cache entry: summary, sort toggle, reviews, Load more. */
function renderReviews(c) {
  const s = c.summary;
  const max = Math.max(1, ...s.histogram.map((h) => h.count));
  const hist = s.histogram.length
    ? `<div class="rev-hist">${s.histogram
        .map(
          (h) => `<div class="rev-hist-row">
              <span class="rev-hist-star">${h.star}★</span>
              <div class="rev-hist-track"><div class="rev-hist-fill" style="width:${
                Math.round((h.count / max) * 100)
              }%"></div></div>
              <span class="rev-hist-count">${bigNumber(h.count)}</span>
            </div>`
        )
        .join("")}</div>`
    : "";

  const counts = [
    s.ratingCount != null ? `${s.ratingCountText ?? bigNumber(s.ratingCount)} ratings` : null,
    s.reviewCount ? `${bigNumber(s.reviewCount)} written` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const summary =
    s.score != null || s.histogram.length
      ? `<div class="rev-summary">
           <div class="rev-score-box">
             <div class="rev-score">${esc(s.scoreText ?? (s.score != null ? s.score.toFixed(1) : "—"))}</div>
             ${reviewStars(s.score)}
             ${counts ? `<div class="rev-score-sub">${esc(counts)}</div>` : ""}
           </div>
           ${hist}
         </div>`
      : `<p>No ratings yet.</p>`;

  const sorts =
    c.reviews.length || c.cursor
      ? `<div class="rev-sorts">${REVIEW_SORTS.map(
          ([value, label]) =>
            `<button type="button" class="ptc-btn${value === c.sort ? " on" : ""}"
               data-review-sort="${value}"${value === c.sort ? " aria-pressed=\"true\"" : ""}>${label}</button>`
        ).join("")}</div>`
      : "";

  const list = c.reviews.length
    ? c.reviews.map(reviewCard).join("")
    : s.reviewCount
      ? `<p>No written reviews on this page.</p>`
      : "";

  const more = c.cursor
    ? `<div class="controls"><button type="button" data-reviews-more>Load more</button></div>`
    : "";

  return `${summary}${sorts}<div class="reviews-list">${list}</div>${more}`;
}

/** One review. */
function reviewCard(r) {
  const avatar = r.author.image
    ? `<img class="review-avatar" src="${esc(r.author.image)}" alt="" loading="lazy">`
    : `<span class="review-avatar"></span>`;
  const meta = [r.score != null ? reviewStars(r.score) : "", r.date ? isoDay(r.date) : ""]
    .filter(Boolean)
    .join(" ");
  return `<div class="review">
      <div class="review-head">
        ${avatar}
        <span class="review-who">${esc(r.author.name)}${
          r.earlyAccess ? `<span class="rev-ea">Early access</span>` : ""
        }</span>
        <span class="review-meta">${meta}</span>
      </div>
      ${r.title ? `<div class="review-title">${esc(r.title)}</div>` : ""}
      ${r.body ? `<div class="review-body">${esc(r.body)}</div>` : ""}
      ${r.helpful ? `<div class="review-helpful">${bigNumber(r.helpful)} found this helpful</div>` : ""}
      ${
        r.devResponse
          ? `<div class="review-dev"><div class="review-dev-label">Developer response</div>${esc(
              r.devResponse
            )}</div>`
          : ""
      }
    </div>`;
}

/** Hook up the Get button, the sort toggle and Load more on a built pane. */
function wireReviews(app, pane) {
  if (!app.id) return;

  pane.querySelector("[data-reviews-get]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    loadReviews(app, pane, { sort: "top", button: e.currentTarget });
  });

  for (const b of pane.querySelectorAll("[data-review-sort]")) {
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const sort = b.dataset.reviewSort;
      if (reviewCache.get(app.id)?.sort === sort) return;
      loadReviews(app, pane, { sort, button: b });
    });
  }

  pane.querySelector("[data-reviews-more]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    loadReviews(app, pane, { more: true, button: e.currentTarget });
  });
}

/**
 * Fetch reviews into the pane. A first press (or a sort change) fetches the
 * summary — once per app — and the first page in the chosen order; Load more
 * appends the next page in the order already showing.
 */
async function loadReviews(app, pane, { sort, more = false, button } = {}) {
  const prev = reviewCache.get(app.id);
  const label = button?.textContent;
  if (button) {
    button.disabled = true;
    button.textContent = more ? "Loading…" : "Loading reviews…";
  }

  try {
    if (more) {
      if (!prev?.cursor) return;
      const page = await appReviews(app.id, { count: REVIEW_PAGE, cursor: prev.cursor, sort: prev.sort });
      prev.reviews = [...prev.reviews, ...page.reviews];
      prev.cursor = page.cursor;
    } else {
      /* The summary is the same whatever the sort, so keep it across a re-sort. */
      const summary = prev?.summary ?? (await appReviewSummary(app.id));
      const page = await appReviews(app.id, { count: REVIEW_PAGE, sort });
      reviewCache.set(app.id, { summary, reviews: page.reviews, cursor: page.cursor, sort });
    }
    if (redrawnMeanwhile(app, pane)) return;
    pane.innerHTML = renderReviews(reviewCache.get(app.id));
    wireReviews(app, pane);
  } catch (err) {
    if (button) {
      button.disabled = false;
      button.textContent = label;
    }
    /* Keep whatever was already showing; add the reason under it. */
    let note = pane.querySelector(".reviews-error");
    if (!note) {
      note = document.createElement("p");
      note.className = "warn reviews-error";
      pane.append(note);
    }
    note.textContent = `Could not load reviews: ${err.message}`;
  }
}

/** Open an app by its store ID through the same path the search box uses. */
function openAppById(id) {
  el.q.value = String(id);
  if (routeView() !== "apps") go("/apps");
  runSearch();
  window.scrollTo({ top: 0 });
}

/* ---------- add-ons (DLC / in-app purchases) ----------
   The store's purchasable extras for an app, on their own tab: each with its
   price and whether this account already owns it. Fetched on Get, paged with
   Load more, cached across redraws — like Reviews. */

function addonsPaneHtml(app) {
  if (!app.id) return `<p>No store ID to read add-ons for.</p>`;
  const c = addonsCache.get(app.id);
  if (c) return renderAddons(c);
  return `<div class="controls"><button type="button" data-addons-get>Get add-ons</button></div>
       <p class="hint">The DLC and in-app purchases this app sells, and which you own.</p>`;
}

function renderAddons(c) {
  if (!c.items.length) return `<p>This app has no add-ons.</p>`;
  const rows = c.items
    .map((a) => {
      const price = a.owned
        ? `<span class="addon-owned">Owned</span>`
        : a.strikethrough && a.strikethrough !== a.price
          ? `<span class="addon-was">${esc(a.strikethrough)}</span> <span class="addon-price">${esc(a.price ?? "—")}</span>`
          : `<span class="addon-price">${esc(a.price ?? "—")}</span>`;
      return `<tr${a.owned ? ' class="owned"' : ""}>
          <td>${esc(a.name)}${a.description ? `<div class="addon-desc">${esc(a.description)}</div>` : ""}</td>
          <td class="addon-pricecell">${price}</td>
        </tr>`;
    })
    .join("");
  const more = c.cursor
    ? `<div class="controls" style="justify-content:center;margin-top:1rem"><button type="button" data-addons-more>Load more</button></div>`
    : "";
  return `<p class="count">${bigNumber(c.total)} add-on${c.total === 1 ? "" : "s"}</p>
     <table><thead><tr><th>Item</th><th>Price</th></tr></thead><tbody>${rows}</tbody></table>${more}`;
}

function wireAddons(app, pane) {
  if (!app.id) return;
  pane.querySelector("[data-addons-get]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    loadAddons(app, pane, { button: e.currentTarget });
  });
  pane.querySelector("[data-addons-more]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    loadAddons(app, pane, { more: true, button: e.currentTarget });
  });
}

async function loadAddons(app, pane, { more = false, button } = {}) {
  const prev = addonsCache.get(app.id);
  if (button) {
    button.disabled = true;
    button.textContent = more ? "Loading…" : "Loading add-ons…";
  }
  try {
    if (more) {
      if (!prev?.cursor) return;
      const page = await appAddons(app.id, { cursor: prev.cursor, loaded: prev.items.length });
      const seen = new Set(prev.items.map((i) => i.id));
      prev.items.push(...page.items.filter((i) => !seen.has(i.id)));
      prev.cursor = page.cursor;
      prev.total = page.total || prev.total;
    } else {
      const page = await appAddons(app.id, {});
      addonsCache.set(app.id, { items: page.items, total: page.total, cursor: page.cursor });
    }
    if (redrawnMeanwhile(app, pane)) return;
    pane.innerHTML = renderAddons(addonsCache.get(app.id));
    wireAddons(app, pane);
  } catch (err) {
    if (button) {
      button.disabled = false;
      button.textContent = more ? "Load more" : "Get add-ons";
    }
    paneError(pane, "addons-error", `Could not load add-ons: ${err.message}`);
  }
}

/* ---------- achievements ----------
   An app's achievements and this account's progress, on their own tab. One
   fetch on Get (keyed by the app and the viewer's own user ID), cached. */

function achPaneHtml(app) {
  if (!app.id) return `<p>No store ID to read achievements for.</p>`;
  const c = achCache.get(app.id);
  if (c) return renderAch(c);
  return `<div class="controls"><button type="button" data-ach-get>Get achievements</button></div>
       <p class="hint">This app's achievements and how far you've got in each. Needs your own access token.</p>`;
}

function renderAch(c) {
  if (!c.achievements.length) return `<p>This app has no achievements.</p>`;
  const cards = c.achievements
    .map((a) => {
      const hidden = a.secret && !a.unlocked;
      const art = a.image
        ? `<img class="ach-art" src="${esc(a.image)}" alt="" loading="lazy">`
        : `<span class="ach-art"></span>`;
      const title = hidden ? "Secret achievement" : esc(a.title ?? "—");
      const desc = hidden ? "Hidden until unlocked." : esc(a.description ?? "");
      const prog =
        !a.unlocked && a.type === "COUNT" && a.target > 0
          ? `<div class="ach-prog">${bigNumber(a.countProgress)} / ${bigNumber(a.target)}</div>`
          : "";
      return `<div class="ach${a.unlocked ? " on" : ""}">
          ${art}
          <div class="ach-body">
            <div class="ach-title">${title}${a.unlocked ? ` <span class="ach-tick">✓</span>` : ""}</div>
            ${desc ? `<div class="ach-desc">${desc}</div>` : ""}
            ${prog}
          </div>
        </div>`;
    })
    .join("");
  const secret = c.secretRemaining ? ` · ${bigNumber(c.secretRemaining)} secret` : "";
  return `<p class="count">${bigNumber(c.earned)} of ${bigNumber(c.total)} earned${secret}</p>
     <div class="ach-grid">${cards}</div>`;
}

function wireAch(app, pane) {
  if (!app.id) return;
  pane.querySelector("[data-ach-get]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    loadAch(app, pane, e.currentTarget);
  });
}

async function loadAch(app, pane, button) {
  if (button) {
    button.disabled = true;
    button.textContent = "Loading achievements…";
  }
  try {
    const data = await appAchievements(app.id);
    achCache.set(app.id, data);
    if (redrawnMeanwhile(app, pane)) return;
    pane.innerHTML = renderAch(data);
  } catch (err) {
    if (button) {
      button.disabled = false;
      button.textContent = "Get achievements";
    }
    paneError(pane, "ach-error", `Could not load achievements: ${err.message}`);
  }
}

/* ---------- leaderboards ----------
   An app's leaderboards, on their own tab. Get lists them and opens the first;
   picking another board or view (everyone, friends, around you) reads that one.
   Each read is one request; nothing is fetched until Get is pressed. */

function lbPaneHtml(app) {
  if (!app.id) return `<p>No store ID to read leaderboards for.</p>`;
  const c = lbCache.get(app.id);
  if (c) return renderLb(c);
  return `<div class="controls"><button type="button" data-lb-get>Get leaderboards</button></div>
       <p class="hint">This app's leaderboards: the top scores, your friends', and where you stand. Needs your own access token.</p>`;
}

function renderLb(c) {
  if (!c.boards.length) return `<p>This app has no leaderboards.</p>`;
  const boardPick = `<select data-lb-board aria-label="Leaderboard">${c.boards
    .map((b) => `<option value="${esc(b.id)}"${b.id === c.board ? " selected" : ""}>${esc(b.title)}</option>`)
    .join("")}</select>`;
  const viewPick = `<select data-lb-view aria-label="Whose scores">${LEADERBOARD_VIEWS.map(
    ([value, label]) => `<option value="${value}"${value === c.view ? " selected" : ""}>${label}</option>`
  ).join("")}</select>`;
  const s = c.shown;
  let body = "";
  if (s) {
    const facts = [
      s.myRank != null ? `your best rank: ${bigNumber(s.myRank)}` : null,
      s.friends != null ? `${bigNumber(s.friends)} friend${s.friends === 1 ? "" : "s"} on it` : null,
    ].filter(Boolean);
    const score = (v) => (v != null && /^-?\d+$/.test(String(v)) ? bigNumber(v) : esc(v ?? "—"));
    const rows = s.entries
      .map(
        (e) => `<tr>
          <td class="lb-rank">${e.rank != null ? bigNumber(e.rank) : "—"}</td>
          <td><span class="lb-player">${e.photo ? `<img src="${esc(e.photo)}" alt="" loading="lazy">` : ""}${esc(e.name ?? "—")}</span></td>
          <td class="lb-score">${score(e.score)}</td>
        </tr>`
      )
      .join("");
    const none =
      c.view === "FRIENDS" ? " from your friends" : c.view === "SELF" ? " around you — you may not have a score on this one" : "";
    body = `<p class="count">${bigNumber(s.entries.length)} entr${s.entries.length === 1 ? "y" : "ies"}${facts.length ? ` · ${facts.join(" · ")}` : ""}</p>
      ${
        s.entries.length
          ? `<table><thead><tr><th>Rank</th><th>Player</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>`
          : `<p class="empty">No entries${none}.</p>`
      }`;
  }
  return `<div class="controls">${boardPick}${viewPick}</div>${body}`;
}

function wireLb(app, pane) {
  if (!app.id) return;
  pane.querySelector("[data-lb-get]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    loadLb(app, pane, e.currentTarget);
  });
  for (const pick of pane.querySelectorAll("[data-lb-board], [data-lb-view]")) {
    pick.addEventListener("click", (e) => e.stopPropagation());
    pick.addEventListener("change", () => {
      const c = lbCache.get(app.id);
      if (!c) return;
      c.board = pane.querySelector("[data-lb-board]").value;
      c.view = pane.querySelector("[data-lb-view]").value;
      showLb(app, pane, c);
    });
  }
}

async function loadLb(app, pane, button) {
  if (button) {
    button.disabled = true;
    button.textContent = "Loading leaderboards…";
  }
  try {
    const boards = await appLeaderboards(app.id);
    const c = { boards, board: boards[0]?.id ?? null, view: "GLOBAL", shown: null };
    lbCache.set(app.id, c);
    if (redrawnMeanwhile(app, pane)) return;
    if (!c.board) {
      pane.innerHTML = renderLb(c);
      return;
    }
    await showLb(app, pane, c);
  } catch (err) {
    if (button) {
      button.disabled = false;
      button.textContent = "Get leaderboards";
    }
    paneError(pane, "lb-error", `Could not load leaderboards: ${err.message}`);
  }
}

/* Read the picked board in the picked view; the pickers are disabled and the count
   line says "Loading…" meanwhile. */
async function showLb(app, pane, c) {
  for (const p of pane.querySelectorAll("[data-lb-board], [data-lb-view]")) p.disabled = true;
  const status = pane.querySelector(".count");
  if (status) status.textContent = "Loading…";
  try {
    c.shown = await leaderboardEntries(c.board, c.view);
    if (redrawnMeanwhile(app, pane)) return;
    pane.innerHTML = renderLb(c);
    wireLb(app, pane);
  } catch (err) {
    c.shown = null;
    if (redrawnMeanwhile(app, pane)) return;
    pane.innerHTML = renderLb(c);
    wireLb(app, pane);
    paneError(pane, "lb-error", `Could not load this leaderboard: ${err.message}`);
  }
}

/* ---------- developer posts ----------
   The posts on the app's store page in the phone app: the developer's news and
   update notes. One fetch on Get, cached. A PC app is asked of the Rift store. */

function postsPaneHtml(app) {
  if (!app.id) return `<p>No store ID to read posts for.</p>`;
  const c = postsCache.get(app.id);
  if (c) return renderPosts(c);
  return `<div class="controls"><button type="button" data-posts-get>Get posts</button></div>
       <p class="hint">The developer's news and update posts on this app's store page. Needs your own access token.</p>`;
}

function renderPosts(posts) {
  if (!posts.length) return `<p>The developer has no posts on this app's store page.</p>`;
  const cards = posts
    .map((p) => {
      const art = p.image ? `<img class="post-art" src="${esc(p.image)}" alt="" loading="lazy">` : "";
      const meta = [p.author, p.time].filter(Boolean).map(esc).join(" · ");
      return `<article class="post">
          ${art}
          <div class="post-body">
            <div class="post-title">${esc(p.title ?? "Untitled post")}</div>
            ${meta ? `<div class="post-meta">${meta}</div>` : ""}
            ${p.body ? `<div class="post-text">${esc(p.body)}</div>` : ""}
          </div>
        </article>`;
    })
    .join("");
  return `<p class="count">${plural(posts.length, "post")}</p>
     <div class="post-list">${cards}</div>`;
}

function wirePosts(app, pane) {
  if (!app.id) return;
  pane.querySelector("[data-posts-get]")?.addEventListener("click", (e) => {
    e.stopPropagation();
    loadPosts(app, pane, e.currentTarget);
  });
}

async function loadPosts(app, pane, button) {
  button.disabled = true;
  button.textContent = "Loading posts…";
  try {
    const posts = await appDevPosts(app.id, app.platform === "PC" ? "RIFT" : undefined);
    postsCache.set(app.id, posts);
    if (redrawnMeanwhile(app, pane)) return;
    pane.innerHTML = renderPosts(posts);
  } catch (err) {
    button.disabled = false;
    button.textContent = "Get posts";
    paneError(pane, "posts-error", `Could not load posts: ${err.message}`);
  }
}

/* A tab's fetch outlives its pane whenever the row is redrawn while it waits (a
   check finishing, a filter keystroke). The redrawn panel was built before the
   cache was filled, so it still offers the Get button: redraw it again from the
   cache rather than filling a pane nobody can see. */
function redrawnMeanwhile(app, pane) {
  if (pane.isConnected) return false;
  refreshRow(app);
  return true;
}

/* A warning line appended under a tab pane, reused by the app-scoped tabs. */
function paneError(pane, cls, text) {
  let note = pane.querySelector("." + cls);
  if (!note) {
    note = document.createElement("p");
    note.className = "warn " + cls;
    pane.append(note);
  }
  note.textContent = text;
}

/* ---------- binary manifest ---------- */

const infoCache = new Map();
const infoOpen = new Set();

function syncInfoButton(button, app) {
  button.textContent = infoOpen.has(app.id) ? "Hide Binary Info" : "Latest Binary Info";
}

/** Second press puts it away; the manifest is only ever fetched once. */
async function toggleAppInfo(app, out, button) {
  if (infoOpen.has(app.id)) {
    infoOpen.delete(app.id);
    out.innerHTML = "";
    syncInfoButton(button, app);
    return;
  }

  infoOpen.add(app.id);
  syncInfoButton(button, app);

  if (infoCache.has(app.id)) {
    drawAppInfo(out, infoCache.get(app.id));
    return;
  }

  button.disabled = true;
  out.innerHTML = `<p>Fetching the binary manifest…</p>`;

  try {
    const info = await appDetails(app.id);
    infoCache.set(app.id, info);
    if (redrawnMeanwhile(app, out)) return;
    drawAppInfo(out, info);
  } catch (err) {
    /* Left open so the reason stays on screen; Hide clears it. */
    out.innerHTML = `<p class="warn">Could not fetch: ${esc(err.message)}</p>`;
  }

  button.disabled = false;
}

/** Bytes as the store reports them, which are plain bytes. */
function mb(bytes) {
  if (!bytes) return null;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** A <dl> from [label, value] pairs, dropping the ones with nothing in them. */
function factList(pairs) {
  return `<dl>${pairs
    .filter(([, v]) => v)
    .map(([k, v]) => `<dt>${k}</dt><dd>${esc(String(v))}</dd>`)
    .join("")}</dl>`;
}

/**
 * A comma list that wraps between its items rather than through them.
 *
 * "Meta Quest 3S, Meta Quest 3, Meta Quest Pro" in a narrow column otherwise
 * breaks after "Meta Quest", which reads as a different headset. The spaces
 * inside each item are made non-breaking so only the commas are break points.
 */
const commas = (items) =>
  items.map((s) => String(s).replace(/ /g, " ")).join(", ");

/**
 * Facts as titled groups laid out beside each other.
 *
 * A flat list of twenty rows is a long scroll for what is really four short
 * lists. Groups that came back empty are dropped rather than left as a heading
 * with nothing under it.
 */
function factGroups(groups) {
  const filled = groups
    .map(([title, pairs]) => [title, pairs.filter(([, v]) => v)])
    .filter(([, pairs]) => pairs.length);

  if (!filled.length) return "";

  return `<div class="facts">${filled
    .map(
      ([title, pairs]) =>
        `<section><h4>${title}</h4>${factList(pairs)}</section>`
    )
    .join("")}</div>`;
}

function drawAppInfo(out, info, title = "Binary manifest") {
  out.innerHTML = `
    <h3>${esc(title)}</h3>
    ${factGroups([
      [
        "Binary",
        [
          ["Package", info.packageName],
          ["Version", info.version && `${info.version} (build ${info.versionCode})`],
          ["File", info.fileName],
          ["Uploaded", info.releasedAt],
        ],
      ],
      [
        "Size",
        [
          ["Download", mb(info.size)],
          ["Space needed", mb(info.requiredSpace)],
          ["OBB", mb(info.obbSize)],
        ],
      ],
      [
        "Needs",
        [
          ["Built for", info.targetSdk && `Android SDK ${info.targetSdk}`],
          ["OS", info.requiredOs],
          ["PSDK", info.requiredPsdk],
          ["Tracking", info.headTracking],
          [
            "External storage",
            info.externalStorage == null ? null : info.externalStorage ? "yes" : "no",
          ],
        ],
      ],
    ])}
    ${
      /* Hashes are 64 characters of hex — they get their own full-width block
         rather than squeezing a column to fit them. */
      info.sha256 || info.checksum || info.certSignature
        ? `<h4>Hashes</h4>${factList([
            ["SHA-256", info.sha256],
            ["MD5", info.checksum],
            ["Cert signature", info.certSignature],
          ])}`
        : ""
    }
    ${
      info.permissions.length
        ? `<h4>Permissions (${info.permissions.length})</h4>
           <ul class="perms">${info.permissions
             .map((p) => `<li>${esc(p)}</li>`)
             .join("")}</ul>`
        : ""
    }`;
}

/* ---------- version history ---------- */

const versionCache = new Map();
const VERSION_PAGE = 100;

/* An app can sit on a dozen channels; four lookups is enough to cover the ones
   anyone downloads from without turning one check into a dozen requests. */
const CHANNEL_LOOKUPS = 4;

/**
 * A build named the way the store names it: binary id, then build number.
 *
 * The id is what a download is addressed by and the build number is what the
 * rest of the page counts in, so the two belong together — "37348935798086923
 * (2811)". Either can be missing on old records, in which case the other is
 * shown on its own rather than beside a dash.
 */
function buildId(v) {
  if (v.id == null) return v.versionCode ?? "—";
  if (v.versionCode == null) return v.id;
  return `${v.id} (${v.versionCode})`;
}

/* ---------- download by binary ID ---------- */

/* The ID (build) column already prints the binary ID beside every version, so
   the shortest route to a single APK is to paste that number back in. Nothing
   is resolved here: a binary ID *is* the address the store's download endpoint
   takes, so this builds the same link the Download button does, addressed by
   hand rather than by row. Entitlement is still Meta's call, not ours. */
function initDirectDownload() {
  el.binGo.addEventListener("click", directDownload);
  el.binId.addEventListener("keydown", (e) => {
    if (e.key === "Enter") directDownload();
  });
  /* Typing again drops the last verdict rather than leaving a stale one sitting
     under a box whose contents have moved on. */
  el.binId.addEventListener("input", () => setBinNote(""));
}

function setBinNote(text, bad = false) {
  el.binNote.textContent = text;
  el.binNote.classList.toggle("bad", bad);
  el.binNote.hidden = !text;
}

/* Deliberately synchronous. A popup only counts as user-initiated while the
   click is still on the stack, so anything awaited here would hand the download
   to the popup blocker instead. */
function directDownload() {
  const id = el.binId.value.trim();

  if (!id) {
    setBinNote("Paste a binary ID first.", true);
    return;
  }

  /* Digits only, and long: a version code is four or five digits and would be
     accepted by a looser test, then 404 as a binary that does not exist. */
  if (!/^\d{8,}$/.test(id)) {
    setBinNote(
      "That is not a binary ID — copy the long number from a build's ID (build) column, not the version code in brackets.",
      true
    );
    return;
  }

  if (!canDownload()) {
    setBinNote(
      "Downloads sign with the account token — add your oc_ac_at on the Settings page first.",
      true
    );
    return;
  }

  window.open(downloadURL(id), "_blank", "noopener");
  setBinNote(
    `Asked the store for binary ${id}. It refuses anything the account is not entitled to.`
  );
}

/**
 * The download cell for one build.
 *
 * A build that reached a channel was published, so it is offered plainly. One
 * that never did is a different proposition: the store may well refuse it even
 * for an account that owns the app, so it is only offered when asked for, and
 * marked red to say it is not the same thing as the blue ones.
 *
 * Either way a download needs an account token to sign with, so without one
 * the button leads to Settings rather than a request that cannot work.
 *
 * A build with an expansion file gets a second link: the APK alone will install
 * and then sit there missing its assets, so the pair belongs together.
 */
/** A Rift (PC) app, whose builds come down as segments rather than one file. */
function isRift(app) {
  return app?.platform === "PC" || app?.platform === "RIFT";
}

/* fflate is vendored so the site stays self-contained; loaded on first use so
   a page that never touches a Rift download never pays for it. */
let _fflate;
async function loadFflate() {
  if (!_fflate) _fflate = await import("./vendor/fflate.module.js?v=149");
  return _fflate;
}

/* Segments fetched ahead of the one being written. Each is a separate CDN request, so
   this is what makes a large build come down at line speed — and, as only this many
   are ever held, what keeps memory flat however big the build is. */
const RIFT_PARALLEL = 8;

/* The site's cache-buster, read off the stylesheet the way index.html's loader does,
   so the download workers follow it without being another number to bump. */
function siteVersion() {
  const v = (document.querySelector('link[href*="style.css"]')?.getAttribute("href").match(/v=(\d+)/) || [])[1];
  return v ? `?v=${v}` : "";
}

/** Where a Rift .zip goes, chosen before anything is fetched. Chrome and Edge: a file
    picked in a save dialog — called straight from the click, which the dialog needs;
    cancelling it throws AbortError. Elsewhere: a stream into the browser's own download
    through js/download-sw.js, handed over as a MessageChannel port the download worker
    writes into. */
async function riftZipTarget(fileName) {
  if (typeof window.showSaveFilePicker === "function") {
    const handle = await window.showSaveFilePicker({
      id: "metadb-rift",
      suggestedName: fileName,
      types: [{ description: "Zip archive", accept: { "application/zip": [".zip"] } }],
    });
    return { kind: "file", handle, where: "file", cleanup() {} };
  }
  if (!navigator.serviceWorker) throw new Error("this browser cannot save a large download as it arrives — use Chrome, Edge or Firefox");

  const reg = await navigator.serviceWorker.register(new URL(`js/download-sw.js${siteVersion()}`, document.baseURI), {
    scope: new URL("js/dl/", document.baseURI).pathname,
  });
  const sw = await new Promise((resolve) => {
    const w = reg.active || reg.waiting || reg.installing;
    if (w.state === "activated") return resolve(w);
    w.addEventListener("statechange", () => w.state === "activated" && resolve(w));
  });
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const ch = new MessageChannel();
  await new Promise((resolve) => {
    ch.port1.onmessage = ({ data }) => data === "ready" && resolve();
    sw.postMessage({ type: "download", id, name: fileName }, [ch.port2]);
  });
  ch.port1.onmessage = null;
  /* The download starts now: a hidden frame asks the worker for the stream. A ping every
     few seconds keeps that worker awake for as long as the download runs. */
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = new URL(`js/dl/${id}/${encodeURIComponent(fileName)}`, document.baseURI).href;
  document.body.appendChild(frame);
  const ping = setInterval(() => sw.postMessage({ type: "ping" }), 10000);
  return {
    kind: "port",
    port: ch.port1,
    where: "download",
    cleanup() {
      clearInterval(ping);
      setTimeout(() => frame.remove(), 60000);
    },
  };
}

/**
 * Download a Rift build as a .zip, written to disk as it is made.
 *
 * The store gives a manifest and a segment base; the build is a tree of files, each
 * cut into fixed-size, content-addressed, zlib-compressed segments. The page fetches
 * the manifest and works out every segment's URL; js/rift-worker.js does the rest off
 * the page's thread — fetching RIFT_PARALLEL ahead, inflating, CRC and writing the .zip
 * in order — so the page only shows progress and never lags. Where it is written is
 * chosen first (riftZipTarget): a save dialog in Chrome and Edge, the browser's own
 * download elsewhere.
 *
 * The button is the status line: it names each phase and re-enables when done, per the
 * build-row button convention. A failure also pops up a notice saying why.
 */
async function downloadRiftBuild(app, data, button) {
  const { riftBuild: binaryId, version } = data;
  if (!canDownload()) {
    go("/settings");
    return;
  }
  const safe = (app.name || "rift-build").replace(/[^\w.-]+/g, "_");
  const zipName = `${safe}_${version || binaryId}`.replace(/[^\w.-]+/g, "_") + ".zip";

  /* Asked first: the save dialog needs the click that started this. */
  let target;
  try {
    target = await riftZipTarget(zipName);
  } catch (err) {
    if (err?.name !== "AbortError") toast({ title: `${app.name || "Rift build"}: could not start the download`, body: err?.message || String(err) });
    return;
  }

  const label = button.textContent;
  button.disabled = true;
  const say = (t) => {
    button.textContent = t;
    button.title = `${app.name}: ${t}`;
  };

  let worker = null;
  try {
    say("Finding build…");
    const { manifestUri, segmentsBaseUri, platform } = await riftMetadata(binaryId);
    if (platform === "ANDROID") throw new Error("this is a Quest build, not a Rift one");
    if (!manifestUri || !segmentsBaseUri) throw new Error("no PC manifest for this build");

    say("Fetching manifest…");
    const manifest = JSON.parse(riftManifestText(await loadFflate(), await riftManifestBytes(manifestUri)));
    const entries = Object.entries(manifest.files || {});
    if (!entries.length) throw new Error("the manifest listed no files");
    /* A segment is [locator, sha256, stored size] (or an object with sha256): the hash
       names it on the CDN and checks it once it arrives. */
    const segHash = (seg) => String(Array.isArray(seg) ? seg[1] : seg.sha256 ?? seg);
    const files = entries.map(([name, file], i) => {
      const hashes = (file.segments || []).map(segHash);
      return {
        path: String(name).split(/[\\/]+/).filter((p) => p && p !== "." && p !== "..").join("/") || `file${i}`,
        size: file.size || 0,
        hashes,
        urls: hashes.map((h) => riftSegmentUrl(segmentsBaseUri, h)),
        directs: hashes.map((h) => riftSegmentDirectUrl(segmentsBaseUri, h)),
      };
    });

    say("Downloading 0%");
    let how = null;
    worker = new Worker(new URL(`js/rift-worker.js${siteVersion()}`, document.baseURI), { type: "module" });
    await new Promise((resolve, reject) => {
      worker.onmessage = ({ data: m }) => {
        if (m.type === "progress") say(`Downloading ${Math.min(99, Math.floor((m.done / m.total) * 100))}% · ${m.file} of ${m.files} files`);
        else if (m.type === "done") resolve((how = m));
        else if (m.type === "error") reject(new Error(m.message));
      };
      worker.onerror = (e) => reject(new Error(e.message || "the download worker could not start"));
      worker.postMessage(
        {
          type: "start",
          files,
          parallel: RIFT_PARALLEL,
          fflateUrl: new URL("js/vendor/fflate.module.js?v=149", document.baseURI).href,
          target: target.kind === "file" ? { kind: "file", handle: target.handle } : { kind: "port", port: target.port },
        },
        target.kind === "port" ? [target.port] : []
      );
    });
    button.textContent = "Downloaded";
    /* How it came: straight from Meta or through the relay, and whether every segment's
       SHA-256 was checked. */
    const came = how?.way === "direct" ? "straight from Meta" : "through the relay";
    const checked = how?.verified && how.verified !== "off" ? "every segment's SHA-256 checked" : "segments not hash-checked";
    button.title = `${target.where === "file" ? `${app.name}: saved ${files.length} files as ${zipName}` : `${app.name}: ${zipName} is in your downloads`} (${came}; ${checked})`;
  } catch (err) {
    /* Nothing was handed to the worker yet: the stream it would have written is shut. */
    if (!worker && target.kind === "port") target.port.postMessage({ abort: true });
    button.textContent = "Failed";
    button.title = `${app.name}: ${err.message}`;
    toast({ title: `${app.name || "Rift build"}: download failed`, body: err.message });
  } finally {
    worker?.terminate();
    target.cleanup();
    button.disabled = false;
    setTimeout(() => {
      if (button.isConnected && (button.textContent === "Downloaded" || button.textContent === "Failed")) button.textContent = label;
    }, 6000);
  }
}

/** manifest.json out of the manifest download: a zip, or failing that gzip or plain. */
function riftManifestText(f, bytes) {
  try {
    const entries = f.unzipSync(bytes, {
      filter: (e) => e.name === "manifest.json" || e.name.endsWith("/manifest.json"),
    });
    const key = Object.keys(entries)[0];
    if (!key) throw new Error("no manifest.json in the archive");
    return new TextDecoder().decode(entries[key]);
  } catch {
    try {
      return new TextDecoder().decode(f.gunzipSync(bytes));
    } catch {
      return new TextDecoder().decode(bytes);
    }
  }
}

function downloadCell(v, offerDev, app = null) {
  if (!v.id) return "";

  const dev = !v.channels.length;
  if (dev && !offerDev) return "";

  /* Rift builds cannot run on a Quest, so inside the headset app they offer nothing. */
  if (IN_APP && isRift(app)) return "";

  /* On the headset tab — and everywhere inside the headset app — the point of a
     build is to put it there, not to keep a copy, so the same row offers
     Install. The build already on the headset is named rather than offered again. */
  if (app?.onHeadset || IN_APP) {
    if (IN_APP && app?.packageName && app.installedVersionCode == null) {
      const have = Number(window.MetaDBApp.installedVersion(app.packageName));
      if (have >= 0) app.installedVersionCode = have;
    }
    if (!canDownload()) {
      return `<a class="dl dl-off" href="/settings"
                title="Add your oc_ac_at account token in Settings">Install</a>`;
    }
    if (app.installedVersionCode && v.versionCode === app.installedVersionCode) {
      return `<span class="on-headset" title="This is what the headset is on">On headset</span>`;
    }
    const older =
      app.installedVersionCode && v.versionCode < app.installedVersionCode;
    return `<button type="button" class="dl${dev ? " dl-dev" : ""}"
              data-install-build="${esc(v.id)}"
              data-version="${esc(v.version)}"
              data-code="${v.versionCode ?? ""}"
              title="${esc(
                older
                  ? `Go back to ${v.version} — uninstalls first, losing this app's data`
                  : `Install ${v.version}`
              )}">Install</button>`;
  }

  /* Rift/PC builds are not a single file — the button pulls the segments down and
     writes them into a .zip as they arrive, so it is a real control, not a link. */
  if (isRift(app)) {
    if (!canDownload()) {
      return `<a class="dl dl-off" href="/settings"
                title="Add your oc_ac_at account token in Settings">Download</a>`;
    }
    return `<button type="button" class="dl${dev ? " dl-dev" : ""}"
              data-rift-build="${esc(v.id)}"
              data-version="${esc(v.version)}"
              title="${esc(
                dev
                  ? `${v.version} — never released to a channel; saved as a .zip as it downloads`
                  : `Download ${v.version} — saved as a .zip as it downloads`
              )}">Download</button>`;
  }

  if (!canDownload()) {
    return `<a class="dl dl-off" href="/settings"
              title="Add your oc_ac_at account token in Settings">Download</a>`;
  }

  const obb = obbs.get(String(v.id));

  return `${
    obb
      ? `<a class="dl dl-obb" href="${esc(downloadURL(obb))}" target="_blank"
            rel="noopener" title="${esc(
              `Expansion file for ${v.version} — binary ${obb}`
            )}">OBB</a>`
      : ""
  }<a class="dl${dev ? " dl-dev" : ""}" href="${esc(downloadURL(v.id))}"
            target="_blank" rel="noopener" title="${esc(
              dev
                ? `${v.fileName || "download"} — never released to a channel`
                : v.fileName || "download"
            )}">Download</a>`;
}

/* Released first by default: most of a history is internal builds, and the
   handful that shipped are what anyone came to look at. */
function drawVersions(
  out,
  list,
  limit,
  mode = loadSettings().buildSort,
  keepScroll = false,
  app = null
) {
  if (!list.length) {
    out.innerHTML = `<p>No builds returned.</p>`;
    return;
  }

  /* Extending the list rebuilds the table, which would otherwise throw the
     reader back to the top of a few hundred rows they had scrolled through. */
  const wasAt = keepScroll ? (out.querySelector(".vscroll")?.scrollTop ?? 0) : 0;

  const ordered = [...list].sort(BUILD_SORTS[mode] ?? BUILD_SORTS.released);
  const page = ordered.slice(0, limit);
  const released = list.filter((v) => v.channels.length).length;
  const offerDev = loadSettings().devDownloads;

  out.innerHTML = `
    <h3>Build history</h3>
    <p class="hint">
      ${list.length} build${list.length === 1 ? "" : "s"}, ${released} of them attached to a
      channel. Showing ${page.length}. Builds that reached a channel can be pulled from
      the store${canDownload() ? " if your account is entitled to them" : ", once an oc_ac_at account token is set in Settings"}.
    </p>
    ${obbNote ? `<p class="warn">${esc(obbNote)}</p>` : ""}
    <div class="build-bar">
      <select class="build-sort" aria-label="Order builds">
        ${BUILD_SORT_LABELS.map(
          ([value, label]) =>
            `<option value="${value}"${value === mode ? " selected" : ""}>${label}</option>`
        ).join("")}
      </select>
    </div>
    <div class="vscroll">
      <table class="vtable">
        <thead>
          <tr><th>Version</th><th>ID (build)</th><th>Date</th><th>Channel</th><th></th></tr>
        </thead>
        <tbody>
          ${page
            .map(
              (v) => `<tr class="${[
                v.channels.length ? "on-channel" : "",
                app?.onHeadset && v.versionCode === app.installedVersionCode
                  ? "installed"
                  : "",
              ]
                .filter(Boolean)
                .join(" ")}">
                <td>${esc(v.version)}</td>
                <td class="bid">${buildId(v)}</td>
                <td>${v.releasedAt ?? "—"}</td>
                <td>${v.channels.length ? esc(v.channels.join(", ")) : "—"}</td>
                <td>${
                  app?.id && app.platform !== "PC" && v.versionCode != null
                    ? `<button type="button" class="build-btn" data-build="${esc(v.versionCode)}"
                         data-build-version="${esc(v.version)}" aria-expanded="false">Details</button>`
                    : ""
                }${downloadCell(v, offerDev, app)}</td>
              </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
    ${
      list.length > page.length
        ? `<button type="button" class="more-versions">Show ${Math.min(
            VERSION_PAGE,
            list.length - page.length
          )} more</button>`
        : ""
    }`;

  const scroller = out.querySelector(".vscroll");
  if (scroller && wasAt) scroller.scrollTop = wasAt;

  /* Details on a build opens that build's own record under its row. The table
     is rebuilt on every draw, so the listener goes on this one's body. */
  out.querySelector("tbody")?.addEventListener("click", (e) => {
    const button = e.target.closest("[data-build]");
    if (!button || !app?.id) return;
    e.stopPropagation();
    toggleBuildDetails(app, button);
  });

  out.querySelector(".more-versions")?.addEventListener("click", (e) => {
    e.stopPropagation();
    drawVersions(out, list, limit + VERSION_PAGE, mode, true, app);
  });

  out.querySelector(".build-sort")?.addEventListener("change", (e) => {
    e.stopPropagation();
    /* Reordering starts the list again rather than keeping a page count that
       was counted against a different order, so the top is where to be. */
    drawVersions(out, list, VERSION_PAGE, e.target.value, false, app);
  });
}

/**
 * Open or close one build's details under its row in the build history.
 *
 * AppBinaryCombinedQuery describes one exact build by version code — size,
 * space, SDK, OBB, hashes, permissions — where Latest Binary Info only ever
 * describes the latest. Asked once per build and kept.
 */
async function toggleBuildDetails(app, button) {
  const row = button.closest("tr");
  const open = row.nextElementSibling?.classList.contains("build-detail");
  if (open) {
    row.nextElementSibling.remove();
    button.setAttribute("aria-expanded", "false");
    return;
  }

  const code = button.dataset.build;
  const key = `${app.id}:${code}`;
  const detail = document.createElement("tr");
  detail.className = "build-detail";
  detail.innerHTML = `<td colspan="${row.children.length}"><div class="panel build-out"></div></td>`;
  row.after(detail);
  button.setAttribute("aria-expanded", "true");
  const out = detail.querySelector(".build-out");
  const title = `Build ${button.dataset.buildVersion} (${code})`;

  if (buildInfo.has(key)) {
    drawAppInfo(out, buildInfo.get(key), title);
    return;
  }

  out.innerHTML = "<p>Asking the store about this build…</p>";
  button.disabled = true;
  button.textContent = "Loading…";
  try {
    const info = await binaryDetails(app.id, code);
    buildInfo.set(key, info);
    drawAppInfo(out, info, title);
  } catch (err) {
    out.innerHTML = `<p class="warn">Could not load this build: ${esc(err.message)}</p>`;
  } finally {
    button.disabled = false;
    button.textContent = "Details";
    syncRelayNote();
  }
}

/**
 * Claim a free app for the signed-in account.
 *
 * The one thing here that writes rather than reads, so it says plainly what it
 * did and leaves the answer on screen — including "you already own this",
 * which is the store's way of saying there was nothing to do.
 */
async function claimOne(app, out, button) {
  button.disabled = true;
  out.innerHTML = `<p>Asking the store for ${esc(app.name)}…</p>`;

  try {
    await claimOffer(app.offerId, el.hmd.value);
    out.innerHTML = `<p class="ok">${esc(app.name)} is on your account. It will
      show up under Your entitlements the next time you fetch them.</p>`;
  } catch (err) {
    out.innerHTML = `<p class="warn">Not claimed: ${esc(err.message)}</p>`;
  }

  button.disabled = false;
  syncRelayNote();
}

/**
 * System apps are listed by package name only. The store can map a package to
 * an ID, but the built-in public token is refused, so this needs a token with
 * more access set on the Settings page.
 */
async function resolveId(app, out, button) {
  button.disabled = true;
  out.innerHTML = `<p>Asking the store for ${esc(app.packageName)}…</p>`;

  try {
    const found = await lookupByPackage(app.packageName);
    /* Gaining an ID changes the app's key (keyOf prefers the ID to the package),
       so its open panel and chosen tab move to the new key — otherwise the
       redraw below closes the panel the answer is shown in. */
    const before = [...open].filter((k) => k.endsWith(`:${keyOf(app)}`));
    const tabs = before.map((k) => layoutState.panelTabs.get(k));
    Object.assign(app, found);
    before.forEach((k, i) => {
      const moved = `${k.slice(0, k.lastIndexOf(":"))}:${keyOf(app)}`;
      open.delete(k);
      open.add(moved);
      if (tabs[i]) layoutState.panelTabs.set(moved, tabs[i]);
    });
    renderAll();
  } catch (err) {
    out.innerHTML = `<p class="warn">Could not resolve: ${esc(err.message)}</p>`;
    button.disabled = false;
  }
}

/* With no status column, the expanded row is where a check reports itself. */
function note(found) {
  if (found?.state === "checking") return `<p>Asking the store…</p>`;
  if (found?.state === "error") return `<p class="warn">Check failed: ${esc(found.error)}</p>`;
  if (found?.state === "outdated" && found.was) {
    return `<p class="warn">Moved on since the stored record, which said ${esc(found.was)}.</p>`;
  }
  return "";
}

/* An app's store traits (GetAppTaxonomy) — the ones its listing does not already
   give: art style, gameplay, theme, immersion, play area, pricing. Asked once per
   app, only for an app that has been checked and whose panel is open, so a bulk
   sweep never adds a request. Needs a signed-in token (the Meta one does). */
const TRAIT_LABELS = {
  CORE_GAMEPLAY: "Gameplay",
  ACTION_TYPE: "Action",
  GAME_THEME: "Theme",
  ART_STYLE: "Art style",
  LEVEL_OF_IMMERSION: "Immersion",
  PLAY_AREA: "Play area",
  PRICING: "Pricing",
};
function traitRows(app) {
  /* Once the app has been checked (its builds or listing are in), not before. */
  if (!app.id || !(listings.get(app.id) || results.get(keyOf(app)))) return [];
  const t = traitInfo.get(app.id);
  if (!t && !["traits", "destinations", "related", "bundles"].some(extraOn)) return [];
  if (!t) {
    const { token, frlToken } = loadSettings();
    if ([token, frlToken].some((x) => (x || "").trim() && !x.includes("|"))) loadTraits(app);
    return [];
  }
  if (!t.list) return [];
  const by = new Map();
  for (const { key, name } of t.list) if (TRAIT_LABELS[key]) by.set(key, [...(by.get(key) ?? []), name]);
  return Object.keys(TRAIT_LABELS)
    .filter((k) => by.has(k))
    .map((k) => [TRAIT_LABELS[k], by.get(k).join(", ")]);
}
/* With the traits come the app's destinations (appDestinations): the places in it
   you can launch straight into, and how many can go together. */
async function loadTraits(app) {
  traitInfo.set(app.id, { loading: true });
  /* Each part only when its extra is on. */
  const ask = (name, fn) => (extraOn(name) ? fn(app.id) : Promise.resolve(null));
  const [list, dest, related, bundles] = await Promise.allSettled([
    ask("traits", appTraits),
    ask("destinations", appDestinations),
    ask("related", relatedApps),
    ask("bundles", appBundles),
  ]);
  const val = (r) => (r.status === "fulfilled" ? r.value : null);
  traitInfo.set(app.id, { list: val(list), dest: val(dest) ?? [], related: val(related) ?? [], bundles: val(bundles) ?? [] });
  refreshRow(app);
}

/* ---------- checking ---------- */

function refreshRow(app) {
  /* An app listed in both views has a row in each; update every one. The whole
     row is rebuilt, not just its status — a store result gains its version and
     build columns only once the check comes back. */
  for (const tr of document.querySelectorAll(`tr.app[data-id="${keyOf(app)}"]`)) {
    /* Rebuild each row in the scope it actually lives in. Getting this wrong is
       how a checked entitlement picked up the "owned" tint: refreshed as the
       main list, its row read as owned rather than as part of the library. */
    const tbody = tr.closest("tbody");
    const scope =
      tbody === el.adbRows
        ? "adb"
        : tbody === el.mineRows
          ? "mine"
          : tbody === el.orgRows
            ? "orgs"
            : tbody === el.defaultRows
              ? "default"
              : tbody === el.plusRows
                ? "plus"
                : tbody === el.storeRows
                  ? "store"
                  : tbody === el.wishRows
                    ? "wishlist"
                : "main";
    const next = tr.nextElementSibling;

    tr.replaceWith(scope === "adb" ? adbRow(app) : appRow(app, scope));
    if (next?.classList.contains("detail")) {
      next.replaceWith(detailRow(app, scope === "adb" ? 5 : undefined, scope));
    }
  }

  /* The overlay holds its own copy of the same panel, so it needs the news. */
  if (isStaged(app)) refreshStage();

  /* Watchlist rows are deliberately not tr.app (so the loop above cannot rebuild
     them with the wrong columns), so a check wouldn't reach an open watchlist
     panel. Rebuild it here — this is what makes its "Check this app" button work. */
  const wrow = el.watchRows?.querySelector(`tr.watch-row[data-id="${keyOf(app)}"]`);
  const wnext = wrow?.nextElementSibling;
  if (wnext?.classList.contains("detail")) {
    const w = readWatch().find((x) => x.id === String(keyOf(app)));
    if (w) wnext.replaceWith(detailRow(appFromWatch(w), 4, "watchlist"));
  }
}

async function checkOne(app, { listing: wantListing = true, channel = false } = {}) {
  const key = keyOf(app);

  if (!app.id) {
    results.set(key, { state: "noid" });
    refreshRow(app);
    return;
  }

  results.set(key, { state: "checking" });
  refreshRow(app);

  /* The store listing rides along with the check: one button, one wait, and
     what the store says about the app lands beside what it says about its
     builds. Separate queries, so the listing is allowed to fail on its own —
     a missing genre is no reason to lose the build history.

     The offer rides along too, but only for apps that did not come from a
     search — Meta apps and an organization's apps carry no offer of their own,
     so this is what lets their free ones show a Get-entitlement button. */
  const wantOffer = wantListing && !app.offerId;
  const [history, store, page, mine] = await Promise.allSettled([
    checkApp(app),
    wantListing ? storeListing(app.id, el.hmd.value) : Promise.resolve(null),
    wantOffer ? appPage(app.id, el.hmd.value) : Promise.resolve(null),
    /* Which channel this account is on. Only Check this app asks — Check
       shown runs this same function, and one more request per app in a sweep
       is not worth a line of text. */
    channel ? myReleaseChannels(app.id) : Promise.resolve(null),
  ]);

  if (mine.status === "fulfilled" && mine.value) myChannels.set(app.id, mine.value);

  /* An offer found this way fills the app in, so the panel condition (free with
     an offer) can light the button and the claim has something to run against.
     The same reply carries the app's artwork, so Show more images has it ready
     without a request of its own. */
  if (page.status === "fulfilled" && page.value) {
    if (page.value.offer) {
      app.offerId = page.value.offer.offerId;
      app.free = page.value.offer.free;
    }
    media.set(app.id, page.value.media);
  }

  /* Only record an outcome when one was asked for, so a sweep does not wipe a
     listing an earlier check already fetched. */
  if (wantListing) {
    listings.set(
      app.id,
      store.status === "fulfilled"
        ? { data: store.value }
        : { error: store.reason.message }
    );
  }

  if (history.status === "rejected") {
    results.set(key, { state: "error", error: history.reason.message });
  } else {
    const latest = history.value;

    /* The check reads the whole history, so hand the build list to the version
       viewer rather than making it fetch the same payload again. */
    if (latest.builds) versionCache.set(app.id, latest.builds);

    /* Nothing stored to compare against — a store result rather than a saved
       record — so report what it is instead of claiming it changed. */
    const primary = primaryOf(app);
    const state = !primary
      ? "info"
      : String(latest.version) !== String(primary.version) ||
          Number(latest.versionCode) !== Number(primary.versionCode)
        ? "outdated"
        : "current";

    results.set(key, {
      state,
      latest,
      was: primary ? `${primary.version} (build ${primary.versionCode})` : null,
    });

    if (loadSettings().obb) await findObbs(latest.channels);
  }

  refreshRow(app);
  syncRelayNote();
}

/**
 * Which of an app's builds ship an OBB, one request per channel.
 *
 * Only the release-channel query knows, and it takes a single channel, so an
 * app on four channels costs four requests — hence the setting. A channel that
 * refuses is skipped rather than failing the check around it: the build history
 * is the point, and a missing OBB link is a smaller loss than no history.
 */
async function findObbs(channels = []) {
  obbNote = "";

  const all = [...new Set(channels.map((c) => c.id).filter(Boolean))];
  /* Skip channels already looked up this session — their OBBs are in the map. */
  const ids = all.filter((id) => !obbChecked.has(id)).slice(0, CHANNEL_LOOKUPS);

  if (!ids.length) {
    /* No channel IDs at all is worth saying; every ID already looked up is not. */
    if (channels.length && !all.length) {
      obbNote = "No OBB lookup: the build history reported no channel IDs.";
    }
    return;
  }

  const replies = await Promise.allSettled(ids.map((id) => channelObbs(id)));
  ids.forEach((id, i) => {
    if (replies[i].status === "fulfilled") obbChecked.add(id);
  });
  for (const reply of replies) {
    if (reply.status !== "fulfilled") continue;
    for (const [binary, obb] of reply.value) obbs.set(binary, obb);
  }

  if (replies.every((r) => r.status === "rejected")) {
    obbNote = `No OBB lookup: ${replies[0].reason.message}`;
  }
}

async function checkList(list, button, label) {
  /* A second press while a sweep runs would start a second sweep beside it. */
  if (!list.length || button.disabled) return;

  button.disabled = true;
  el.checkAll.disabled = true;
  el.checkOrg.disabled = true;
  try {
    /* Mark the ones with no store ID up front rather than counting them. */
    const checkable = [];
    for (const app of list) {
      if (app.id) checkable.push(app);
      else await checkOne(app);
    }

    /* The store's version query takes one app per call — an array of IDs is
       rejected outright — so the only way to speed a long list up is to have
       several in flight at once. Kept modest so nobody's relay gets hammered. */
    const CONCURRENCY = 6;
    let cursor = 0;
    let done = 0;

    async function worker() {
      while (cursor < checkable.length) {
        const app = checkable[cursor++];
        /* Check shown runs the same full check as Check this app on every app —
           build history, OBB pairings, and the store listing (organization,
           genres, rating, …) — so nothing needs a second per-app check after. */
        await checkOne(app);
        done += 1;
        button.textContent = `Checking ${done} of ${checkable.length}…`;
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, checkable.length) }, worker)
    );
  } finally {
    button.textContent = label;
    button.disabled = false;
    el.checkAll.disabled = false;
    el.checkOrg.disabled = false;
  }
}

/* ---------- util ---------- */

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/* Last of all, once every const above exists. boot() reaches `visible`,
   `LIBRARIES` and other declarations further down this file, so calling it up
   with the other init functions is a temporal-dead-zone error — it only ever
   worked because its first statement used to be an await, which let the rest of
   the module finish evaluating first. */
boot();

/* ---------- download by binary ID ---------- */

/* The box is a side door most people never need, so it only appears when
   switched on in Settings. Hiding it takes any note it left with it. */
function syncBinRow() {
  const on = loadSettings().binDownload;
  el.binRow.hidden = !on;
  if (!on) el.binNote.hidden = true;
}

/* ---------- guided tour ----------
   Runs once, the first time the Apps and games screen is shown, and again
   whenever Take the tour in the footer is pressed. It points at the real
   controls rather than describing them from a distance: a ring around each
   one, the rest of the page dimmed, and a card beside it. Skip, Done or
   Escape all count as finished. */

/* The first match that is actually on screen: each layout has its own
   navigation, and the ones not in use are there but hidden. */
function tourTarget(selector) {
  return [...document.querySelectorAll(selector)].find((e) => e.getClientRects().length) ?? null;
}

function tourSteps() {
  return [
    {
      target: ".topbar h1",
      title: "What this is",
      body:
        "MetaDB reads the Meta Quest store live: every release channel and every build an app " +
        "has had, including the ones that never shipped. Nothing is stored — each list is " +
        "fetched when you ask for it. Not affiliated with Meta.",
    },
    {
      target: '.nav a[data-view="settings"]',
      title: "Start with a token",
      body:
        "Search and most lists need your own access token: sign in at secure.oculus.com and " +
        "copy the oc_www_at cookie into Settings. Downloads also want oc_ac_at. Without one, " +
        "a built-in token reads public LIVE builds and nothing else.",
    },
    {
      target: "#q",
      title: "Search the store",
      body:
        "Type an app name, or paste an app ID, a meta.com store link or an Android package " +
        "name. It works out which one it is.",
    },
    {
      target: "#view-apps table",
      title: "Open an app",
      body:
        "Click a result, then press Check this app. It pulls the release channels and the " +
        "full build history in one go, and builds that reached a channel get a Download button.",
    },
    {
      target: ".nav",
      title: "The other screens",
      body:
        "Apps also holds the Store (its front page and Horizon+), the default apps, Horizon " +
        "worlds, an organization's apps and the watchlist. User has your headsets and their OS " +
        "updates, your Library (what you own, bought and wished for), people, photos and your " +
        "avatar. Device has ADB.",
    },
  ];
}

function initTour() {
  el.tourAgain.addEventListener("click", () => {
    if (routeView() && routeView() !== "apps") {
      /* applyView runs on the hash change; start once the screen is in. */
      go("/apps");
      setTimeout(startTour, speed() + 50);
    } else {
      startTour();
    }
  });
}

/** First visit only. */
function maybeTour() {
  if (tour || loadSettings().tourDone) return;
  /* Let the screen finish arriving so the ring lands where things end up. */
  setTimeout(() => {
    if (!tour && !loadSettings().tourDone && !el.viewApps.hidden) startTour();
  }, speed() + 50);
}

function startTour() {
  if (tour) return;

  const ring = document.createElement("div");
  ring.className = "tour-ring";
  ring.setAttribute("aria-hidden", "true");

  const card = document.createElement("div");
  card.className = "tour-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-labelledby", "tourTitle");
  card.setAttribute("aria-describedby", "tourBody");
  card.innerHTML = `
    <p class="tour-count"></p>
    <h3 id="tourTitle" class="tour-title"></h3>
    <p id="tourBody" class="tour-body"></p>
    <div class="tour-actions">
      <button type="button" data-tour="skip">Skip</button>
      <span class="tour-gap"></span>
      <button type="button" data-tour="back">Back</button>
      <button type="button" data-tour="next">Next</button>
    </div>`;

  document.body.append(ring, card);

  /* Scroll and resize already arrive at most once a frame. */
  const onMove = () => placeTour();
  const onKey = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      endTour();
    }
  };

  tour = {
    steps: tourSteps(),
    index: 0,
    ring,
    card,
    onMove,
    onKey,
    returnFocus: document.activeElement,
  };

  card.addEventListener("click", (e) => {
    const action = e.target.closest("[data-tour]")?.dataset.tour;
    if (action === "skip") endTour();
    else if (action === "back") showStep(tour.index - 1);
    else if (action === "next") {
      if (tour.index === tour.steps.length - 1) endTour();
      else showStep(tour.index + 1);
    }
  });
  window.addEventListener("resize", onMove);
  window.addEventListener("scroll", onMove, { passive: true });
  document.addEventListener("keydown", onKey, true);

  showStep(0);
  /* Moving between steps may glide; the first placement should not. */
  if (animates()) requestAnimationFrame(() => tour?.ring.classList.add("tour-move"));
}

function showStep(index) {
  const { steps, card } = tour;
  tour.index = Math.max(0, Math.min(index, steps.length - 1));
  const step = steps[tour.index];
  const last = tour.index === steps.length - 1;

  card.querySelector(".tour-count").textContent = `${tour.index + 1} of ${steps.length}`;
  card.querySelector(".tour-title").textContent = step.title;
  card.querySelector(".tour-body").textContent = step.body;
  card.querySelector('[data-tour="back"]').disabled = tour.index === 0;
  card.querySelector('[data-tour="next"]').textContent = last ? "Done" : "Next";
  /* Skip means nothing on the last step, where Done already ends it. */
  card.querySelector('[data-tour="skip"]').hidden = last;

  const target = tourTarget(step.target);
  if (target && target.getClientRects().length) {
    target.scrollIntoView({ block: "center", behavior: animates() ? "smooth" : "auto" });
  }
  placeTour();
  card.querySelector('[data-tour="next"]').focus({ preventScroll: true });
}

/* Everything is position: fixed, so it is placed from the viewport rect and
   re-placed on scroll and resize. The card goes under its target when there is
   room, over it when there is not, and is kept 16px off every edge. */
function placeTour() {
  if (!tour) return;
  const { ring, card, steps, index } = tour;
  const target = tourTarget(steps[index].target);
  const gutter = 16;
  const gap = 12;
  const pad = 6;

  const cardW = card.offsetWidth;
  const cardH = card.offsetHeight;

  if (!target || !target.getClientRects().length) {
    /* Nothing to point at on this screen width — the card stands alone in the
       middle, and the whole page stays dimmed. */
    ring.classList.add("tour-ring--none");
    card.style.left = `${Math.max(gutter, (innerWidth - cardW) / 2)}px`;
    card.style.top = `${Math.max(gutter, (innerHeight - cardH) / 2)}px`;
    return;
  }
  ring.classList.remove("tour-ring--none");

  const r = target.getBoundingClientRect();
  ring.style.top = `${r.top - pad}px`;
  ring.style.left = `${r.left - pad}px`;
  ring.style.width = `${r.width + pad * 2}px`;
  ring.style.height = `${r.height + pad * 2}px`;

  let top = r.bottom + pad + gap;
  if (top + cardH > innerHeight - gutter) top = r.top - pad - gap - cardH;
  top = Math.max(gutter, Math.min(top, innerHeight - gutter - cardH));

  const left = Math.max(gutter, Math.min(r.left, innerWidth - gutter - cardW));

  card.style.top = `${top}px`;
  card.style.left = `${left}px`;
}

/** Ends the tour, however it ended, and remembers that it has been seen. */
function endTour() {
  if (!tour) return;
  const { ring, card, onMove, onKey, returnFocus } = tour;
  tour = null;

  window.removeEventListener("resize", onMove);
  window.removeEventListener("scroll", onMove);
  document.removeEventListener("keydown", onKey, true);
  ring.remove();
  card.remove();

  try {
    saveSettings({ tourDone: true });
  } catch {}
  if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
}

/* ---------- the account: saved worlds, and what the Entitlement tab reads ----------
   Saved worlds is its own screen, built like Headsets: nothing is fetched
   until its button is pressed, and the filter and sort work on what came back.
   Playtime and cloud backups have no screen: an opened app's Entitlement tab
   fetches them, when asked, for every headset at once. */

function initAccountTabs() {
  el.worldLoad.addEventListener("click", loadWorlds);
  for (const [value, label] of WORLD_SHELVES) el.worldShelf.append(new Option(label, value));
  el.worldShelfGo.addEventListener("click", loadShelf);
  el.worldMore.addEventListener("click", () => browseMore(pagedWorlds()));
  el.worldTabs.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-world-tab]");
    if (tab) setWorldTab(tab.dataset.worldTab);
  });
  el.creatorFind.addEventListener("click", findCreator);
  el.creatorQ.addEventListener("keydown", (e) => {
    if (e.key === "Enter") findCreator();
  });
  el.creatorQ.addEventListener("input", () => setCreatorNote(""));
  el.creatorGo.addEventListener("click", loadCreatorWorlds);
  el.worldQ.addEventListener("input", renderWorlds);
  el.worldSort.addEventListener("change", renderWorlds);
  el.worldLookupGo.addEventListener("click", lookUpWorld);
  el.worldLookup.addEventListener("keydown", (e) => {
    if (e.key === "Enter") lookUpWorld();
  });
  el.worldLookup.addEventListener("input", () => setWorldNote(""));
  /* A world row opens to its details, like an app row; the details themselves
     wait for the panel's Get details button. */
  el.worldRows.addEventListener("click", (e) => {
    const get = e.target.closest("button[data-world-load]");
    if (get) return getWorldDetails(get.dataset.worldLoad);
    if (e.target.closest("tr.detail")) return;
    const row = e.target.closest("tr[data-world]");
    if (row) toggleWorld(row.dataset.world);
  });
  el.worldRows.addEventListener("keydown", (e) => {
    const row = e.target.closest?.("tr[data-world]");
    if (row && e.target === row && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      toggleWorld(row.dataset.world);
    }
  });
  renderWorlds();
}

/** The headsets this account owns, fetching the list if it has not been yet. */
async function ownedHeadsets() {
  /* Also while a fetch is still out: the list is empty until it lands. */
  if (!devicesAsked || devicesNote || devicesLoading) await loadDevices();
  if (devicesNote) throw new Error(devicesNote);
  return deviceList.filter((d) => d.ownership !== "shared" && d.serial);
}

/* Whether the account owns an app comes from the Quest library, read once —
   the Entitlements screen's copy when that is the Quest library, otherwise a
   fetch of its own that leaves the screen alone. */
function library() {
  return libraryToken === loadSettings().token ? libraryNames : null;
}

function appNames() {
  if (library()) return Promise.resolve(libraryNames);
  /* Several lists can ask at once; they share the one fetch. */
  layoutState.names ??= (async () => {
    const { token } = loadSettings();
    let list = mineKind === "quest" && mineList.length ? mineList : null;
    let error = "";
    if (!list) {
      try {
        list = await myEntitlements("quest");
      } catch (err) {
        list = [];
        error = err.message;
      }
    }
    libraryNames = new Map(list.map((a) => [a.id, a]));
    libraryToken = token;
    libraryError = error;
    layoutState.names = null;
    return libraryNames;
  })();
  return layoutState.names;
}

/* A headset by its model, with the serial masked the way Headsets masks it —
   or in full once Show serials has been pressed there. */
function headsetLabel(serial) {
  const d = deviceList.find((x) => x.serial === serial);
  const model = d?.model ?? "Unknown headset";
  return `${model} (${showSerials ? serial : maskSerial(serial)})`;
}

function textMatch(q, ...fields) {
  return !q || fields.some((f) => String(f ?? "").toLowerCase().includes(q));
}

/** Seconds as hours and minutes. */
function playLength(seconds) {
  const mins = Math.round(seconds / 60);
  if (mins < 1) return seconds > 0 ? "under a minute" : "none";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}

/** Seconds since the epoch as a date, the way the rest of the site writes them. */
function isoDay(seconds) {
  return seconds ? new Date(seconds * 1000).toISOString().slice(0, 10) : "—";
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/* One fetch at a time per list: a second Get pressed on another app while the
   first is out joins it rather than starting another. */
function loadPlaytime() {
  playState.promise ??= fetchPlaytime().finally(() => (playState.promise = null));
  return playState.promise;
}

function loadBackups() {
  backupState.promise ??= fetchBackups().finally(() => (backupState.promise = null));
  return backupState.promise;
}

/* Redraws every opened panel, in the lists and in the overlay. */
function renderAccountTabs() {
  renderAll();
  refreshStage();
}

/* One request per headset. A headset the store refuses is skipped and
   counted, not fatal: the others' numbers are still worth having. */
async function fetchPlaytime() {
  Object.assign(playState, { asked: true, loading: true, note: "" });
  renderAccountTabs();

  const rows = [];
  let failed = 0;
  let serials = [];
  try {
    serials = (await ownedHeadsets()).map((d) => d.serial);
    await appNames();
    for (const serial of serials) {
      try {
        for (const r of await headsetPlaytime(serial)) rows.push({ ...r, serial });
      } catch (err) {
        failed++;
        if (failed === serials.length) throw err;
      }
    }
    if (failed) playState.note = `${plural(failed, "headset")} could not be read.`;
  } catch (err) {
    playState.note = err.message || "Could not load playtime.";
  } finally {
    playState.rows = rows;
    playState.loading = false;
    renderAccountTabs();
    syncRelayNote();
  }
}

/* One request covers every headset: the query takes a list of serials. */
async function fetchBackups() {
  Object.assign(backupState, { asked: true, loading: true, note: "" });
  renderAccountTabs();

  let rows = [];
  try {
    const serials = (await ownedHeadsets()).map((d) => d.serial);
    await appNames();
    rows = serials.length ? await cloudBackups(serials) : [];
  } catch (err) {
    backupState.note = err.message || "Could not load cloud backups.";
  } finally {
    backupState.rows = rows;
    backupState.loading = false;
    renderAccountTabs();
    syncRelayNote();
  }
}

/* The key a playtime or backup record belongs under — the same one keyOf gives
   the app it is about, so a record finds its app without a lookup table. */
function recordKey(r) {
  return r.appId ?? r.packageName ?? "?";
}

/**
 * One table in an opened app, in the same form as its Channels: a heading, a
 * line saying what it adds up to, and the rows. Or that it is waiting, that
 * the store refused, or that there is nothing — in that order.
 */
function accountTable({ title, state, what, none, rows, summary, head, cells, load }) {
  let body;
  /* With `load`, nothing is fetched until its button is pressed, and the
     button says it is working while it is. */
  if (load && !state.asked) body = `<button type="button" data-load="${load.key}">${load.label}</button>`;
  else if (load && state.loading) body = `<button type="button" disabled>Loading…</button>`;
  else if (state.loading || !state.asked) body = `<p>Asking the store for ${what}…</p>`;
  else if (state.note && !state.rows.length) body = `<p class="warn">${esc(state.note)}</p>`;
  else if (!rows.length) body = `<p>${none ?? `No ${what} for this app.`}</p>`;
  else
    body = `<p class="hint">${summary}</p>
      <div class="vscroll short">
        <table class="vtable plain">
          <thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
          <tbody>${rows.map((r) => `<tr>${cells(r)}</tr>`).join("")}</tbody>
        </table>
      </div>`;
  return `${title ? `<h3>${title}</h3>` : ""}${body}`;
}

/**
 * One app's playtime ("play") or cloud backups ("backup") as a table, for its
 * Entitlement tab. With `load`, nothing is fetched until its button is pressed.
 */
function accountSections(app, scope, { load = false } = {}) {
  const key = keyOf(app);

  if (scope === "backup") {
    const backs = backupState.rows
      .filter((r) => recordKey(r) === key)
      .sort((a, b) => (b.backedUpAt ?? 0) - (a.backedUpAt ?? 0));
    const size = backs.reduce((sum, r) => sum + r.size, 0);
    return accountTable({
      title: "Cloud backups",
      state: backupState,
      what: "cloud backups",
      rows: backs,
      load: load ? { key: "backup", label: "Get cloud backups" } : null,
      summary: `${plural(backs.length, "backup")}, ${esc(mb(size) ?? "0 MB")} in all, the latest ${esc(
        isoDay(backs[0]?.backedUpAt)
      )}.`,
      head: ["Headset", "Type", "Size", "Backed up"],
      cells: (r) =>
        `<td>${esc(r.serial ? headsetLabel(r.serial) : "—")}</td>` +
        `<td>${esc(r.type ? words(r.type) : "—")}</td>` +
        `<td>${esc(mb(r.size) ?? "—")}</td>` +
        `<td>${esc(isoDay(r.backedUpAt))}</td>`,
    });
  }

  const plays = playState.rows
    .filter((r) => recordKey(r) === key)
    .sort((a, b) => b.seconds - a.seconds);
  const played = plays.reduce((sum, r) => sum + r.seconds, 0);
  return accountTable({
    title: "Playtime by headset",
    state: playState,
    what: "playtime in the last 28 days",
    rows: plays,
    load: load ? { key: "play", label: "Get playtime" } : null,
    summary: played
      ? `${esc(playLength(played))} in the last 28 days, on ${plural(plays.length, "headset")}.`
      : `On ${plural(plays.length, "headset")}, but not played in the last 28 days.`,
    head: ["Headset", "Played, 28 days"],
    cells: (r) => `<td>${esc(headsetLabel(r.serial))}</td><td>${esc(playLength(r.seconds))}</td>`,
  });
}

/* ---------- DLC you own ---------- */

function loadIaps() {
  iapState.promise ??= fetchIaps().finally(() => (iapState.promise = null));
  return iapState.promise;
}

async function fetchIaps() {
  Object.assign(iapState, { asked: true, loading: true, note: "" });
  try {
    iapState.byApp = await ownedIaps();
    iapState.rows = [...iapState.byApp.values()].flat();
  } catch (err) {
    iapState.byApp = new Map();
    iapState.rows = [];
    iapState.note = err.message || "Could not load DLC.";
  } finally {
    iapState.loading = false;
    renderAll();
    refreshStage();
    syncRelayNote();
  }
}

/** The DLC you own in one app, once the account's purchases have been asked for. */
function dlcTable(app) {
  const items = [...(iapState.byApp.get(app.id) ?? [])].sort(
    (a, b) => (b.grantedAt ?? 0) - (a.grantedAt ?? 0)
  );
  return accountTable({
    title: "DLC you own",
    state: iapState,
    what: "DLC you own",
    rows: items,
    /* Fetched only when asked, like playtime and backups: one request covers
       every app, so a press here fills the DLC in everywhere. */
    load: { key: "dlc", label: "Get DLC" },
    summary: `${plural(items.length, "item")} on this account.`,
    head: ["Item", "Type", "Granted", "Expires", "State"],
    cells: (r) =>
      `<td>${esc(r.name)}</td>` +
      `<td>${esc(r.type ? words(r.type) : "—")}</td>` +
      `<td>${esc(isoDay(r.grantedAt))}</td>` +
      `<td>${esc(r.expiresAt ? isoDay(r.expiresAt) : "Never")}</td>` +
      `<td>${esc(r.state ? words(r.state) : "—")}</td>`,
  });
}

/* ---------- saved worlds ---------- */

async function loadWorlds() {
  if (worldState.loading) return;
  Object.assign(worldState, { asked: true, loading: true, note: "" });
  el.worldLoad.disabled = true;
  el.worldLoad.textContent = "Loading…";
  renderWorlds();

  try {
    const { count, worlds } = await savedWorlds();
    worldState.rows = worlds;
    worldState.count = count;
  } catch (err) {
    worldState.rows = [];
    worldState.count = 0;
    worldState.note = err.message || "Could not load saved worlds.";
  } finally {
    worldState.loading = false;
    el.worldLoad.disabled = false;
    el.worldLoad.textContent = "Get saved worlds";
    renderWorlds();
    syncRelayNote();
  }
}

/* ---------- worlds: four tabs, each with its own list ----------
   Top worlds and Creator are paged lists — fetched a page at a time, with
   Load more asking for the next. Look up collects worlds found by ID, Saved is
   the account's saved worlds. The table shows the list of the tab that is on. */

function setWorldTab(tab) {
  worldTab = tab;
  for (const b of el.worldTabs.querySelectorAll("[data-world-tab]")) {
    const on = b.dataset.worldTab === tab;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", String(on));
  }
  for (const p of el.viewWorlds.querySelectorAll("[data-world-pane]")) {
    p.hidden = p.dataset.worldPane !== tab;
  }
  renderWorlds();
}

/** The paged list behind the tab that is on, if it has one. */
function pagedWorlds() {
  return worldTab === "top" ? shelfState : worldTab === "creator" ? creatorState : null;
}

/** Start a paged list: `fetchPage(cursor)` resolves to { worlds, cursor }. */
async function browseWorlds(state, label, fetchPage, button) {
  if (state.loading) return;
  Object.assign(state, { rows: [], cursor: null, label, fetchPage, asked: true, note: "" });
  await browseMore(state, button);
}

async function browseMore(state, button = el.worldMore) {
  if (!state || state.loading || !state.fetchPage) return;
  const label = button.textContent;
  state.loading = true;
  state.note = "";
  button.disabled = true;
  button.textContent = "Loading…";
  renderWorlds();
  try {
    const page = await state.fetchPage(state.cursor);
    const have = new Set(state.rows.map((w) => w.id));
    state.rows.push(...page.worlds.filter((w) => !have.has(w.id)));
    state.cursor = page.cursor;
  } catch (err) {
    state.note = err.message || "Could not load these worlds.";
  } finally {
    state.loading = false;
    button.disabled = false;
    button.textContent = label;
    renderWorlds();
    syncRelayNote();
  }
}

function loadShelf() {
  const [source, name] = WORLD_SHELVES.find(([s]) => s === el.worldShelf.value) ?? WORLD_SHELVES[0];
  browseWorlds(shelfState, name, (cursor) => worldShelf(source, cursor), el.worldShelfGo);
}

function setCreatorNote(text, bad = false) {
  el.creatorNote.textContent = text;
  el.creatorNote.classList.toggle("bad", bad);
  el.creatorNote.hidden = !text;
}

/* Find creator lists the matching accounts; Get their worlds lists the
   picked one's published worlds. */
async function findCreator() {
  const text = el.creatorQ.value.trim();
  if (!text) {
    setCreatorNote("Type a username or name first.", true);
    return;
  }
  el.creatorFind.disabled = true;
  el.creatorFind.textContent = "Searching…";
  setCreatorNote("");
  try {
    const people = await searchPeople(text);
    el.creatorPick.replaceChildren(
      ...people.map(
        (p) =>
          new Option(
            p.alias ? `@${p.alias}${p.name && p.name !== p.alias ? ` — ${p.name}` : ""}` : p.name || p.id,
            p.id
          )
      )
    );
    el.creatorPick.hidden = el.creatorGo.hidden = !people.length;
    if (!people.length) setCreatorNote(`No one matches "${text}".`, true);
  } catch (err) {
    setCreatorNote(err.message || "Could not search people.", true);
  } finally {
    el.creatorFind.disabled = false;
    el.creatorFind.textContent = "Find creator";
    syncRelayNote();
  }
}

function loadCreatorWorlds() {
  const opt = el.creatorPick.selectedOptions[0];
  if (!opt) return;
  const who = opt.textContent.split(" — ")[0];
  browseWorlds(creatorState, `By ${who}`, (cursor) => publishedWorlds(opt.value, cursor), el.creatorGo);
}

/* Function declarations, not consts: renderWorlds first runs during module
   setup, before a const down here would be initialised. */
function worldSorter(mode) {
  const most = (key) => (a, b) => (b[key] ?? -1) - (a[key] ?? -1);
  if (mode === "visits" || mode === "online" || mode === "likes") return most(mode);
  if (mode === "az") return (a, b) => a.name.localeCompare(b.name);
  if (mode === "za") return (a, b) => b.name.localeCompare(a.name);
  return null;
}

function bigNumber(n) {
  return n == null ? "—" : Number(n).toLocaleString();
}

/** Every world any tab holds, for finding one by ID wherever it came from. */
function anyWorld(id) {
  return [...worldLookups, ...shelfState.rows, ...creatorState.rows, ...worldState.rows].find((w) => w.id === id);
}

function renderWorlds() {
  const q = el.worldQ.value.trim().toLowerCase();
  const sort = worldSorter(el.worldSort.value);
  const paged = pagedWorlds();
  const all =
    worldTab === "lookup" ? worldLookups : worldTab === "saved" ? worldState.rows : paged.rows;
  const shown = all.filter((w) => textMatch(q, w.name, w.id));
  const rows = sort ? shown.sort(sort) : shown;

  const art = loadSettings().images;
  /* The rows are rebuilt from scratch — when a world's details land, say — so
     a focused row gets its focus back afterwards. */
  const focused = document.activeElement?.closest?.("#worldRows tr[data-world]")?.dataset.world;
  el.worldRows.innerHTML = rows
    .map(
      (w) => `<tr class="app" tabindex="0" data-world="${esc(w.id)}" aria-expanded="${worldOpen.has(w.id)}">
      <td class="name">${
        art && w.image ? `<img class="art" src="${esc(w.image)}" alt="" loading="lazy">` : ""
      }${esc(w.name)}</td>
      <td class="num c-wid">${esc(w.id)}</td>
      <td class="num">${bigNumber(w.visits)}</td>
      <td class="num">${bigNumber(w.online)}</td>
      <td class="num">${bigNumber(w.likes)}</td>
    </tr>${worldOpen.has(w.id) ? worldDetail(w) : ""}`
    )
    .join("");
  if (focused) el.worldRows.querySelector(`tr[data-world="${CSS.escape(focused)}"]`)?.focus();
  for (const img of el.worldRows.querySelectorAll(".world-pics img"))
    img.addEventListener("error", () => img.closest("figure")?.remove(), { once: true });

  /* What the tab that is on says when its list is empty, and its count. */
  const state = worldTab === "saved" ? worldState : paged;
  const loading = state?.loading ?? false;
  const asked = worldTab === "lookup" ? worldLookups.length > 0 : state.asked;
  const prompt = {
    top: "Pick a list and press Get worlds.",
    creator: "Find a creator by username or name, pick them, then press Get their worlds.",
    lookup: "Paste a world ID or a horizon.meta.com world link and press Look up world.",
    saved: "Press Get saved worlds to list the worlds this account has saved.",
  }[worldTab];
  el.worldEmpty.hidden = rows.length > 0 || loading;
  el.worldEmpty.textContent = !asked
    ? prompt
    : all.length
      ? "Nothing matches."
      : state?.note || (worldTab === "saved" ? "This account has no saved worlds." : "No worlds here.");

  let line = "";
  if (all.length) {
    const noun = worldTab === "saved" ? "saved world" : "world";
    const counted = rows.length === all.length ? plural(all.length, noun) : `${rows.length} of ${plural(all.length, noun)}`;
    line = `${paged ? `${paged.label}: ` : ""}${counted}${paged?.cursor ? ", more to load" : ""}.`;
    if (worldTab === "saved" && worldState.count > all.length) line += ` The store reports ${worldState.count}.`;
    if (state?.note && paged) line += ` ${state.note}`;
  }
  el.worldCount.textContent = loading ? "Asking the store…" : line;

  /* The whole bar, as on Purchases, so an empty row leaves no gap under the list. */
  el.worldMoreBar.hidden = !paged?.cursor || paged.loading;
}

/* ---------- the search box in the bar ----------
   It is always there, whatever screen is showing. Enter runs the search where
   it is and brings the results up if they are not already on screen. */

function initSearchBar() {
  el.q.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !["", "apps"].includes(routeView())) go("/apps");
  });
}

/* ---------- an app's Entitlement tab ---------- */

/** Ownership, release channel, DLC, playtime and backups for one app, from the account's side. */
function yourCopy(app) {
  if (!app.id) return "<p>No store ID, so nothing on the account can be matched to it.</p>";
  const names = library();
  const own = names?.get(app.id);
  const ownLine = !names
    ? "<p>Asking the store what this account owns…</p>"
    : libraryError
      ? `<p class="warn">Could not read your Quest library: ${esc(libraryError)}</p>`
      : own
      ? `<p class="hint">In your Quest library — ${esc(own.state ? words(own.state) : "owned")}, from ${esc(
          grantLabel(own.grant)
        )}${own.lastUsed ? `, last played ${esc(isoDay(own.lastUsed))}` : ""}.</p>`
      : `<p class="hint">Not in your Quest library.</p>`;

  return `<h3>Ownership</h3>${ownLine}${channelSection(app)}${
    app.platform === "PC" ? "" : dlcTable(app)
  }${accountSections(app, "play", { load: true })}`;
}

/* ---------- the Cloud tab ----------
   An app's cloud backups on their own tab: the backups Meta holds for it across your
   headsets, each openable for its download details (FetchUserCloudBackup), and what its
   developer puts in a backup (backupRulesSection). Backups are one account-wide fetch
   (backupState), so a press here fills them in for every app at once. Needs your own token. */
function cloudPaneHtml(app) {
  if (!app.id) return `<p>No store ID to read cloud backups for.</p>`;
  let list;
  if (!backupState.asked) {
    list = `<div class="controls"><button type="button" data-load="cloudbackups">Get cloud backups</button></div>
       <p class="hint">The app-data backups Meta holds for this app across your headsets — a game's saves, progress and settings. Needs your own access token.</p>`;
  } else if (backupState.loading) {
    list = `<div class="controls"><button type="button" disabled>Loading…</button></div>`;
  } else if (backupState.note && !backupState.rows.length) {
    list = `<p class="warn">${esc(backupState.note)}</p>`;
  } else {
    const backs = backupState.rows
      .filter((r) => recordKey(r) === keyOf(app))
      .sort((a, b) => (b.backedUpAt ?? 0) - (a.backedUpAt ?? 0));
    list = backs.length ? backupsTable(backs) : `<p>No cloud backups for this app.</p>`;
  }
  return `${list}${app.platform !== "PC" ? backupRulesSection(app) : ""}`;
}

/* The backups table, each row openable for its details. */
function backupsTable(backs) {
  const size = backs.reduce((sum, r) => sum + r.size, 0);
  const rows = backs
    .map((r) => {
      const open = Boolean(backupDetailCache.get(r.id));
      return `<tr>
          <td>${esc(r.serial ? headsetLabel(r.serial) : "—")}</td>
          <td>${esc(r.type ? words(r.type) : "—")}</td>
          <td>${esc(mb(r.size) ?? "—")}</td>
          <td>${esc(isoDay(r.backedUpAt))}</td>
          <td class="backup-act"><button type="button" class="build-btn" data-backup-detail="${esc(r.id)}" aria-expanded="${open}">${open ? "Hide" : "Details"}</button></td>
        </tr>${backupDetailRow(r)}`;
    })
    .join("");
  return `<p class="hint">${plural(backs.length, "backup")}, ${esc(mb(size) ?? "0 MB")} in all, the latest ${esc(
    isoDay(backs[0]?.backedUpAt)
  )}.</p>
    <div class="vscroll short">
      <table class="vtable plain">
        <thead><tr><th>Headset</th><th>Type</th><th>Size</th><th>Backed up</th><th></th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

/* One backup's details, in a row under it — fetched on Details, cached, toggled on Hide. */
function backupDetailRow(r) {
  const c = backupDetailCache.get(r.id);
  if (!c) return "";
  let inner;
  if (c.loading) inner = `<span class="muted">Loading backup details…</span>`;
  else if (c.error) inner = `<span class="warn">${esc(c.error)}</span>`;
  else {
    const d = c.detail;
    const facts = [
      d.segments != null ? `${bigNumber(d.segments)} segment${d.segments === 1 ? "" : "s"}` : null,
      d.checksum ? `checksum ${esc(d.checksum.slice(0, 20))}${d.checksum.length > 20 ? "…" : ""}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    /* A download button for the blob — or one per segment when it was uploaded in
       pieces. The address itself is not printed: it is long, signed, and the button
       already carries it. No address at all: say so, and list
       the field names the reply did carry (names only, never values), so where the
       store put it this time can be read off the screen. */
    const dlBtn = (url, label) =>
      `<a class="backup-dl" href="${esc(url)}" target="_blank" rel="noopener" download>${esc(label)}</a>`;
    const where = d.downloadUri
      ? `<div class="backup-dl-row">${dlBtn(d.downloadUri, "Download backup")}</div>`
      : d.segmentUris?.length
        ? `<div class="backup-dl-row">${d.segmentUris
            .map((u, i) => dlBtn(u, `Segment ${i + 1} of ${d.segmentUris.length}`))
            .join("")}</div>`
        : `<span class="muted">No download address returned.</span>${
            d.fields?.length
              ? `<div class="backup-fields">The store's reply carried only: <span class="mono">${esc(d.fields.join(", "))}</span></div>`
              : ""
          }`;
    inner = `${where}
        ${facts ? `<div class="backup-facts">${facts}</div>` : ""}
        <p class="hint backup-note">End-to-end encrypted with a key kept in the headset that made it (and your PIN, if you set one), so only a headset can restore it. Download it, then read the downloaded file here to see how it is put together — it is read in this browser and sent nowhere.</p>
        <div class="backup-dl-row"><button type="button" class="backup-dl" data-backup-pick="${esc(r.id)}">${
          c.reading ? "Reading…" : "Read a downloaded copy"
        }</button><input type="file" hidden data-backup-file="${esc(r.id)}"></div>
        ${backupReadHtml(c)}`;
  }
  return `<tr class="backup-detail"><td colspan="5">${inner}</td></tr>`;
}

/* ---------- reading a downloaded cloud backup ----------
   The blob is a run of records, each opening with three 32-bit numbers (the format,
   1 1 1 so far) and the 64-character fingerprint of the key that locked it, then
   that record's ciphertext. The key never leaves the headset, so what is inside
   cannot be read; what can is the container: its format, which key, how many
   records and how big, and whether the file is the one the store describes. The
   file is read here and sent nowhere. */
async function readBackupBlob(file, expectedChecksum) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf.length < 76) throw new Error("This file is too short to be a cloud backup.");
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const version = [dv.getUint32(0), dv.getUint32(4), dv.getUint32(8)];
  const key = new TextDecoder().decode(buf.subarray(12, 76));
  if (!/^[0-9a-f]{64}$/.test(key)) throw new Error("This file doesn't start like a Quest cloud backup.");

  /* Every record start: the same 76-byte head again. */
  const head = buf.subarray(0, 76);
  const starts = [];
  for (let i = 0; i <= buf.length - 76; i++) {
    if (buf[i] !== head[0] || buf[i + 12] !== head[12] || buf[i + 75] !== head[75]) continue;
    let same = true;
    for (let j = 1; j < 76 && same; j++) same = buf[i + j] === head[j];
    if (same) {
      starts.push(i);
      i += 75;
    }
  }
  const sizes = starts.map((at, k) => (starts[k + 1] ?? buf.length) - at - 76);

  /* How random the ciphertext is, in bits per byte (8 is the most): sampled from
     the records, so a large backup is not walked twice. */
  const counts = new Array(256).fill(0);
  let seen = 0;
  for (const [k, at] of starts.entries()) {
    if (starts.length > 200 && k % Math.ceil(starts.length / 200)) continue;
    for (let i = at + 76, end = at + 76 + Math.min(sizes[k], 4096); i < end; i++) counts[buf[i]]++;
    seen += Math.min(sizes[k], 4096);
  }
  const entropy = seen ? -counts.reduce((h, n) => (n ? h + (n / seen) * Math.log2(n / seen) : h), 0) : null;

  const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
  const want = String(expectedChecksum || "").toLowerCase().replace(/[^0-9a-f]/g, "");
  return {
    name: file.name,
    size: buf.length,
    version: version.join("."),
    key,
    records: starts.length,
    smallest: Math.min(...sizes),
    largest: Math.max(...sizes),
    entropy,
    sha,
    checksum: want.length === 64 ? want === sha : null,
  };
}

/** What reading a downloaded backup found, for its detail row. */
function backupReadHtml(c) {
  if (c.readError) return `<p class="warn">${esc(c.readError)}</p>`;
  const r = c.read;
  if (!r) return "";
  const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${(n / 1024).toFixed(1)} KB`);
  return factGroups([
    [
      `What ${esc(r.name)} is`,
      [
        ["Format", `Quest cloud backup, version ${r.version}`],
        ["Size", `${kb(r.size)} (${bigNumber(r.size)} bytes)`],
        [
          "Records",
          `${bigNumber(r.records)} encrypted record${r.records === 1 ? "" : "s"}${
            r.records > 1 ? `, ${kb(r.smallest)} to ${kb(r.largest)} each` : ""
          }`,
        ],
        ["Locked with key", `${r.key.slice(0, 12)}…${r.key.slice(-12)} — held by the headset that made it`],
        [
          "Inside",
          r.entropy != null && r.entropy > 7.9
            ? `Ciphertext throughout (${r.entropy.toFixed(2)} bits per byte); no file names or sizes are stored in the clear`
            : r.entropy != null
              ? `${r.entropy.toFixed(2)} bits per byte — less random than ciphertext usually is`
              : null,
        ],
        [
          "Checksum",
          r.checksum === true
            ? "Matches the store's — this is the backup listed above"
            : r.checksum === false
              ? "Doesn't match the store's — this may be a different backup"
              : `SHA-256 ${r.sha.slice(0, 16)}…`,
        ],
      ],
    ],
  ]);
}

/* The Read button opens the file picker beside it; the picked file is read and its
   findings join that backup's details. Delegated, as the rows are redrawn often. */
function initBackupReader() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-backup-pick]");
    if (!b) return;
    e.stopPropagation();
    b.parentElement.querySelector("[data-backup-file]")?.click();
  });
  document.addEventListener("change", async (e) => {
    const input = e.target.closest?.("[data-backup-file]");
    const file = input?.files?.[0];
    if (!file) return;
    const id = input.dataset.backupFile;
    const c = backupDetailCache.get(id);
    if (!c?.detail) return;
    Object.assign(c, { reading: true, read: null, readError: null });
    renderAccountTabs();
    try {
      c.read = await readBackupBlob(file, c.detail.checksum);
    } catch (err) {
      c.readError = err.message || "Could not read this file.";
    }
    c.reading = false;
    renderAccountTabs();
  });
}

/* Details opens (fetching once), Hide closes. */
function toggleBackupDetail(id) {
  const cur = backupDetailCache.get(id);
  if (cur?.loading) return;
  if (cur) {
    backupDetailCache.delete(id);
    renderAccountTabs();
    return;
  }
  backupDetailCache.set(id, { loading: true });
  renderAccountTabs();
  fetchCloudBackup(id)
    .then((detail) => backupDetailCache.set(id, { detail }))
    .catch((err) => backupDetailCache.set(id, { error: `Could not load backup details: ${err.message}` }))
    .finally(() => renderAccountTabs());
}

/* What an app's cloud backups hold: whether it is backed up at all, and the paths its
   developer left out. Everything else in its data is in the backup. */
function backupRulesSection(app) {
  const c = backupRulesCache.get(app.id);
  let body;
  if (!c) body = `<button type="button" data-load="backuprules">Get backup settings</button>`;
  else if (c.loading) body = `<button type="button" disabled>Loading…</button>`;
  else if (c.error) body = `<p class="warn">${esc(c.error)}</p>`;
  else if (c.rules.enabled === false) body = `<p class="hint">This app is not backed up to the cloud: its developer has cloud backup switched off.</p>`;
  else {
    const on = c.rules.enabled ? "This app's data is backed up to the cloud" : "The store did not say whether this app is backed up";
    body = c.rules.excluded.length
      ? `<p class="hint">${on}, except ${plural(c.rules.excluded.length, "path")} its developer left out:</p>
         <ul class="backup-excluded">${c.rules.excluded.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`
      : `<p class="hint">${on}, all of it: its developer left nothing out.</p>`;
  }
  return `<h3>What gets backed up</h3>${body}`;
}

/* ReleaseChannelsQuery, from the account's side: the channel this account is on
   for the app, and every channel it can see — public ones, and any private
   beta it has been let into. */
function channelSection(app) {
  const mine = myChannels.get(app.id);
  const failed = layoutState.channelErrors.get(app.id);
  let body;
  if (failed) body = `<p class="warn">${esc(failed)}</p>`;
  else if (!mine && layoutState.channelAsked.has(app.id)) body = `<button type="button" disabled>Loading…</button>`;
  else if (!mine) body = `<button type="button" data-load="channels">Get release channels</button>`;
  else if (mine.none) body = "<p>Needs your own access token, set in Settings.</p>";
  else if (!mine.channels.length) body = "<p>The store lists no release channels for this account.</p>";
  else {
    const on = mine.channels.find((c) => c.id === mine.current);
    body = `<p class="hint">${
      on ? `This account is on <strong>${esc(on.name)}</strong>.` : "This account is on none of them."
    } ${plural(mine.channels.length, "channel")} it can see.</p>
      <div class="vscroll short">
        <table class="vtable plain">
          <thead><tr><th>Channel</th><th>Version</th><th>Build</th><th>Open to</th><th></th></tr></thead>
          <tbody>${mine.channels
            .map(
              (c) => `<tr>
                <td>${esc(c.name)}</td>
                <td>${esc(c.version ?? "—")}</td>
                <td>${c.versionCode ?? "—"}</td>
                <td>${c.public ? "Everyone" : "Invited"}</td>
                <td>${c.id === mine.current ? "You're on this" : ""}</td>
              </tr>`
            )
            .join("")}</tbody>
        </table>
      </div>`;
  }
  return `<h3>Release channels</h3>${body}`;
}

/* The Entitlement tab reads one thing on its own when first opened — whether
   the account owns the app, one request. The rest wait for their buttons:
   release channels, DLC, playtime (one request per headset) and cloud
   backups. */
function wantYourCopy() {
  if (!library()) appNames().then(() => renderAccountTabs());
}

/** A Get button on the Entitlement tab: fetch that one list. */
function loadForApp(app, what) {
  if (what === "dlc") return loadIaps();
  if (what === "play") return loadPlaytime();
  if (what === "backup" || what === "cloudbackups") return loadBackups();
  if (what === "backuprules" && app?.id && !backupRulesCache.get(app.id)?.loading) {
    backupRulesCache.set(app.id, { loading: true });
    renderAccountTabs();
    backupRules(app.id)
      .then((rules) => backupRulesCache.set(app.id, { rules }))
      .catch((err) => backupRulesCache.set(app.id, { error: `Could not load backup settings: ${err.message}` }))
      .finally(() => renderAccountTabs());
    return;
  }
  if (what === "channels" && app?.id && !layoutState.channelAsked.has(app.id)) {
    layoutState.channelAsked.add(app.id);
    layoutState.channelErrors.delete(app.id);
    renderAccountTabs();
    myReleaseChannels(app.id)
      .then((found) => myChannels.set(app.id, found ?? { none: true, current: null, channels: [] }))
      .catch((err) => layoutState.channelErrors.set(app.id, err.message || "Could not load release channels."))
      .finally(() => renderAccountTabs());
  }
}

/* ---------- a saved world's details ---------- */

function toggleWorld(id) {
  if (worldOpen.has(id)) worldOpen.delete(id);
  else {
    worldOpen.add(id);
  }
  renderWorlds();
  el.worldRows.querySelector(`tr[data-world="${CSS.escape(id)}"]`)?.focus();
}

/** The Get details button: every read about one world, once. */
function getWorldDetails(id) {
  if (!worldInfo.has(id)) loadWorld(id);
  loadWorldFlags(id);
}

async function loadWorld(id) {
  const world = anyWorld(id);
  if (!world) return;
  worldInfo.set(id, { loading: true, data: null, note: "" });
  renderWorlds();
  try {
    const data = await worldDetails(world);
    /* The headset Store's world page: genres, rating, similar worlds. */
    if (extraOn("worldExtras")) data.store = await worldStoreExtras(world.id, data.storeDestinationId).catch(() => null);
    worldInfo.set(id, { loading: false, data, note: "" });
  } catch (err) {
    worldInfo.set(id, { loading: false, data: null, note: err.message || "Could not load this world." });
  } finally {
    renderWorlds();
    syncRelayNote();
  }
}

/* Beta, cloud streaming and the door panel (creator, comfort, description, who
   can visit, players now, capacity): five small reads, once per world, when Get details
   is pressed. A line the store says nothing about is simply left out. */
async function loadWorldFlags(id) {
  if (worldFlagInfo.has(id)) return;
  worldFlagInfo.set(id, "loading");
  renderWorlds();
  try {
    worldFlagInfo.set(id, await worldFlags(id));
  } catch {
    worldFlagInfo.set(id, {});
  }
  renderWorlds();
}

const yesNo = (v) => (v == null ? null : v ? "Yes" : "No");

/** An opened world: where it lives, when you were there, and its pictures. */
function worldDetail(w) {
  const info = worldInfo.get(w.id);
  const flags = worldFlagInfo.get(w.id);
  let body;
  if (!info) body = `<button type="button" data-world-load="${esc(w.id)}">Get details</button>`;
  else if (info.loading) body = `<button type="button" disabled>Loading…</button>`;
  else if (info.note) body = `<p class="warn">${esc(info.note)}</p>`;
  else {
    const d = info.data;
    const asking = flags === "loading";
    const f = asking ? {} : flags ?? {};
    /* The editor's door panel adds the large screenshot; it joins the world's own pictures. */
    const images = f.screenshot && !d.images.some((i) => i.uri === f.screenshot)
      ? [...d.images, { label: "Screenshot", uri: f.screenshot }]
      : d.images;
    const pictures = loadSettings().images
      ? images.length
        ? `<h3>Pictures</h3><div class="world-pics">${images
            .map(
              (i) => `<figure><img src="${esc(i.uri)}" alt="${esc(`${w.name}: ${i.label}`)}" loading="lazy">
                 <figcaption>${esc(i.label)}</figcaption></figure>`
            )
            .join("")}</div>`
        : ""
      : images.length
        ? `<p class="hint">${plural(images.length, "picture")} — switch on Show app art in search results, in Settings, to see them.</p>`
        : "";
    const ask = (v) => (asking ? "Asking…" : v);
    const comfort = f.comfort ? f.comfort.charAt(0) + f.comfort.slice(1).toLowerCase().replace(/_/g, " ") : null;
    body = `${factGroups([
      [
        "World",
        [
          ["World ID", w.id],
          ["Creator", ask(f.creator)],
          ["Destination ID", d.destinationId],
          ["Last visited", d.lastVisit ? isoDay(d.lastVisit) : d.destinationId ? "Not recorded" : null],
          ["Opens in", d.apps.join(", ")],
          ["Players now", ask(f.playersNow == null ? null : String(f.playersNow))],
          ["Capacity", ask(f.capacity == null ? null : `${f.capacity} per instance`)],
          ["Comfort", ask(comfort)],
          ["Maturity", ask(f.maturity ? words(f.maturity) : null)],
          ["Under-18s", ask(f.youth ? words(f.youth) : null)],
          ["Published", ask(f.privacy ? words(f.privacy) : null)],
          ["Members only", ask(yesNo(f.membersOnly))],
          ["In search", ask(yesNo(f.searchable))],
          ["Phone & desktop", ask(yesNo(f.xscreen))],
          ["Mixed reality", ask(yesNo(f.mixedReality))],
          ["Beta", ask(yesNo(f.beta))],
          ["Cloud streaming", ask(yesNo(f.streamable))],
          ["Runtime", ask(f.runtime)],
          ["Genres", d.store?.genres?.length ? d.store.genres.join(", ") : null],
          ["Content rating", d.store?.rating],
          ["Visited by you", d.store?.visited == null ? null : d.store.visited ? "Yes" : "No"],
        ],
      ],
      ["Similar worlds", (d.store?.similar ?? []).map((x) => [esc(x.name), x.price || "—"])],
    ])}${
      f.description ? `<h3>Description</h3><p>${esc(f.description).replace(/\n/g, "<br>")}</p>` : ""
    }${
      d.launchLink ? `<h3>Launch link</h3><p class="world-link">${esc(launchTarget(d.launchLink))}</p>` : ""
    }${pictures}`;
  }
  return `<tr class="detail"><td colspan="5"><div class="panel">${body}</div></td></tr>`;
}

/** A world's launch link: the deeplink inside the store's JSON wrapper when it has one. */
function launchTarget(raw) {
  try {
    const j = JSON.parse(raw);
    return j?.ovr_social_launch?.deeplink_message || raw;
  } catch {
    return raw;
  }
}

/* ---------- looking a world up ---------- */

function setWorldNote(text, bad = false) {
  el.worldLookupNote.textContent = text;
  el.worldLookupNote.classList.toggle("bad", bad);
  el.worldLookupNote.hidden = !text;
}

/**
 * Look a world up by its ID or link and open it at the top of the list. A world
 * already listed — saved, or looked up before — is simply opened.
 */
async function lookUpWorld() {
  const id = parseWorldId(el.worldLookup.value);
  if (!id) {
    setWorldNote("That is not a world ID — paste the long number, or a horizon.meta.com world link.", true);
    return;
  }
  setWorldNote("");

  /* A world another tab already holds needs no request — it just joins the
     Look up list. */
  const known = anyWorld(id);
  if (known) worldLookups = [known, ...worldLookups.filter((w) => w.id !== id)];
  else {
    el.worldLookupGo.disabled = true;
    el.worldLookupGo.textContent = "Looking up…";
    try {
      const world = await lookupWorld(id);
      worldLookups = [world, ...worldLookups.filter((w) => w.id !== world.id)];
    } catch (err) {
      setWorldNote(`Not found: ${err.message}`, true);
      return;
    } finally {
      el.worldLookupGo.disabled = false;
      el.worldLookupGo.textContent = "Look up world";
      syncRelayNote();
    }
  }

  worldOpen.add(id);
  setRoute({ world: id });
  renderWorlds();
  el.worldRows.querySelector(`tr[data-world="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
}

/* Setup finished: the start-up check in index.html stands down. */
window.__metadbStarted = true;
