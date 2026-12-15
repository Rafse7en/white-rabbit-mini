/**
 * DevTools Engine - Lazy-loaded module
 * Contains IDB wrappers, Chrome API, and observation layer
 * Loaded on-demand when a tab needs browser control
 */

// === IndexedDB Wrappers ===
const Te = () => {
    let le, ue, de, fe, pe, me, he, ge, _e, ve, ye, be, xe, Se, Ce, we;
    return {
        init: () => {
            le = (e, t) => t.some(t => e instanceof t),
            fe = new WeakMap,
            pe = new WeakMap,
            me = new WeakMap,
            he = {
                get: (e, t, n) => {
                    if (e instanceof IDBTransaction) {
                        if (t === "done") return fe.get(e);
                        if (t === "store") return n.objectStoreNames[1] ? void 0 : n.objectStore(n.objectStoreNames[0]);
                    }
                    return e[t];
                },
                set: (e, t, n) => { e[t] = n; return true; },
                has: (e, t) => e instanceof IDBTransaction && (t === "done" || t === "store") || t in e
            },
            ge = e => me.get(e),
            _e = ["get", "getKey", "getAll", "getAllKeys", "count"],
            ve = ["put", "add", "delete", "clear"],
            ye = {},
            be = (e => ({
                ...e,
                get: (t, n, r) => {
                    const i = ye[t];
                    if (i) return i;
                    const a = ye[t] = async (e, ...t) => {
                        const a = this.transaction(e, n ? "readwrite" : "readonly"),
                              o = a.store;
                        if (n) o = o.index(t.shift());
                        return (await Promise.all([o[n](...t), n && a.done]))[0];
                    };
                    return a;
                },
                has: (t, n) => !!ye[t] || e.has(t, n)
            })),
            xe = {},
            Se = new WeakMap,
            Ce = new WeakMap,
            we = {
                get: (e, t) => {
                    if (!["advance", "continue", "continuePrimaryKey"].includes(t)) return e[t];
                    const n = xe[t];
                    if (n) return n;
                    const r = xe[t] = function (...e) {
                        Se.set(this, Ce.get(this)[t](...e));
                    };
                    return r;
                }
            },
            te = e => ({
                ...e,
                get: (t, n, r) => {
                    const i = ce(t, n);
                    return i ? se : e.get(t, n, r);
                },
                has: (t, n) => ce(t, n) || e.has(t, n)
            }),
            ce = (e, t) => t === Symbol.asyncIterator && le(e, [IDBIndex, IDBObjectStore, IDBCursor]) || t === "iterate" && le(e, [IDBIndex, IDBObjectStore]),
            se = e => {
                const t = this;
                if (!(t instanceof IDBCursor) || !(t = async (e, ...t) => e.apply(ge(this), t), ie(this.request))) return;
                const n = new Proxy(t, we);
                for (Ce.set(n, t), me.set(n, ge(t)); t;) yield n, t = await (Se.get(n) || t.continue()), Se.delete(n);
            },
            ie = e => {
                if (e instanceof IDBRequest) return C(e);
                if (pe.has(e)) return pe.get(e);
                const t = re(e);
                return Object.is(t, e) || (pe.set(e, t), me.set(t, e)), t;
            },
            re = e => typeof e === "function" ? ne(e) : (e instanceof IDBTransaction && ee(e), le(e, [IDBIndex, IDBObjectStore, IDBCursor]) ? new Proxy(e, he) : e),
            ne = e => typeof e === "function" ? (r, ...t) => { e.apply(ge(this), t), ie(this.request); } : (r, ...t) => ie(e.apply(ge(this), t)),
            ee = e => {
                const t = new Promise((t, n) => {
                    const r = () => { e.removeEventListener("complete", i), e.removeEventListener("error", a), e.removeEventListener("abort", a); };
                    const i = () => { t(), r(); };
                    const a = () => { n(e.error || new DOMException("AbortError", "AbortError")), r(); };
                    e.addEventListener("complete", i), e.addEventListener("error", a), e.addEventListener("abort", a);
                });
                fe.set(e, t);
            },
            ae = (e, t, { blocked: n, upgrade: r, blocking: i, terminated: a } = {}) => {
                const o = indexedDB.open(e, t),
                      s = ie(o);
                return r && o.addEventListener("upgradeneeded", e => r(ie(o.result), e.oldVersion, e.newVersion, ie(o.transaction), e)),
                       n && o.addEventListener("blocked", e => n(e.oldVersion, e.newVersion, e)),
                       s.then(e => { a && e.addEventListener("close", () => a()); i && e.addEventListener("versionchange", e => i(e.oldVersion, e.newVersion, e)); });
            },
            oe = (e, t) => {
                if (!(e instanceof IDBDatabase && !(t in e) && typeof t === "string")) return;
                if (ye[t]) return ye[t];
                const n = t.replace(/FromIndex$/, ""),
                      r = t !== n,
                      i = ve.includes(n);
                return !(n in (r ? IDBIndex : IDBObjectStore).prototype) || !(i || _e.includes(n)) ? void 0 : ye[t] = async (e, ...t) => {
                    const a = this.transaction(e, i ? "readwrite" : "readonly"),
                          o = a.store;
                    return r && (o = o.index(t.shift())), (await Promise.all([o[n](...t), i && a.done]))[0];
                };
            },
            se = async function* (...e) {
                const t = this;
                if (!(t instanceof IDBCursor) || !(t = await t.openCursor(...e))) return;
                const n = new Proxy(t, we);
                for (Ce.set(n, t), me.set(n, ge(t)); t;) yield n, t = await (Se.get(n) || t.continue()), Se.delete(n);
            },
            ce = e => t === Symbol.asyncIterator && le(e, [IDBIndex, IDBObjectStore, IDBCursor]) || t === "iterate" && le(e, [IDBIndex, IDBObjectStore]),
            C = e => {
                const t = new Promise((t, n) => {
                    const r = () => { e.removeEventListener("success", i), e.removeEventListener("error", a); };
                    const i = () => { t(ie(e.result)), r(); };
                    const a = () => { n(e.error), r(); };
                    e.addEventListener("success", i), e.addEventListener("error", a);
                });
                me.set(t, e);
                return t;
            },
            ee = e => fe.has(e) ? void 0 : new Promise((t, n) => {
                const r = () => { e.removeEventListener("complete", i), e.removeEventListener("error", a), e.removeEventListener("abort", a); };
                const i = () => { t(), r(); };
                const a = () => { n(e.error || new DOMException("AbortError", "AbortError")), r(); };
                e.addEventListener("complete", i), e.addEventListener("error", a), e.addEventListener("abort", a);
            }),
            te = e => { he = e(he); },
            ie = e => {
                if (e instanceof IDBRequest) return C(e);
                if (pe.has(e)) return pe.get(e);
                const t = re(e);
                return Object.is(t, e) || (pe.set(e, t), me.set(t, e)), t;
            },
            ae = (e, t, { blocked: n, upgrade: r, blocking: i, terminated: a } = {}) => {
                const o = indexedDB.open(e, t),
                      s = ie(o);
                return r && o.addEventListener("upgradeneeded", e => r(ie(o.result), e.oldVersion, e.newVersion, ie(o.transaction), e)),
                       n && o.addEventListener("blocked", e => n(e.oldVersion, e.newVersion, e)),
                       s.then(e => { a && e.addEventListener("close", () => a()); i && e.addEventListener("versionchange", e => i(e.oldVersion, e.newVersion, e)); });
            },
            oe = (e, t) => {
                if (!(e instanceof IDBDatabase && !(t in e) && typeof t === "string")) return;
                if (ye[t]) return ye[t];
                const n = t.replace(/FromIndex$/, ""),
                      r = t !== n,
                      i = ve.includes(n);
                return !(n in (r ? IDBIndex : IDBObjectStore).prototype) || !(i || _e.includes(n)) ? void 0 : ye[t] = async (e, ...t) => {
                    const a = this.transaction(e, i ? "readwrite" : "readonly"),
                          o = a.store;
                    return r && (o = o.index(t.shift())), (await Promise.all([o[n](...t), i && a.done]))[0];
                };
            },
            se = async function* (...e) {
                const t = this;
                if (!(t instanceof IDBCursor) || !(t = await t.openCursor(...e))) return;
                const n = new Proxy(t, we);
                for (Ce.set(n, t), me.set(n, ge(t)); t;) yield n, t = await (Se.get(n) || t.continue()), Se.delete(n);
            };
        }
    };
};

// === Observation Layer ===
const Ee = () => {
    let Oe, De;
    return {
        init: () => {
            De = "nanobrowser",
            Oe = null;
        },
        open: (e, t = 1) => {
            if (Oe) return Promise.resolve(Oe);
            const n = ae(De, t, {
                upgrade: (e, t, n, r, i) => {
                    if (t < 1) {
                        e.createObjectStore("conversations", { keyPath: "id" }).createIndex("updatedAt", "updatedAt");
                        e.createObjectStore("entries", { keyPath: "id" }).createIndex("conversationId", "conversationId");
                        e.createObjectStore("runs", { keyPath: "conversationId" }).createIndex("status", "status");
                        e.createObjectStore("blobs", { keyPath: "id" }).createIndex("conversationId", "conversationId");
                        e.createObjectStore("shortcuts", { keyPath: "id" });
                    }
                }
            });
            Oe = n;
            return n;
        },
        close: () => { Oe?.then(e => e.close()), Oe = null; }
    };
};

// === Export ===
export { Te as idb, Ee as db };
