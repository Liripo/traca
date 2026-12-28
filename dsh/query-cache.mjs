const limit = 5
const lifetime = 24 * 60 * 60 * 1000

// IndexedDB preserves shared paper references and the Sets in Crossref reviews.
// Keep just the LRU index small so a lookup never loads all five datasets.
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("traca.search-cache.v1", 1)
    request.onupgradeneeded = () => request.result.createObjectStore("results")
    request.onerror = request.onblocked = reject
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

function transaction(db, change) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("results", "readwrite")
    const store = tx.objectStore("results")
    const index = store.get("recent")
    let read
    index.onsuccess = () => {
      read = change(store, index.result || [])
    }
    tx.oncomplete = () => resolve(read?.result)
    tx.onabort = () => reject(tx.error)
  })
}

function memoryStore() {
  const data = new Map()
  return {
    get: (key) => ({ result: structuredClone(data.get(key)) }),
    put: (value, key) => data.set(key, structuredClone(value)),
    delete: (key) => data.delete(key),
  }
}

// One submitted search owns its candidates, the last institution choice and
// the last opened trajectory. Following a candidate never spends another slot.
export function createQueryCache({ online = () => navigator.onLine, now = Date.now } = {}) {
  const memory = memoryStore()
  let database
  let timer
  let active = false

  function prune() {
    return update(() => {})
  }

  async function update(action) {
    database ??= openDatabase().catch(() => null)
    const db = await database
    function change(store, recent) {
      const time = now()
      const valid = recent.filter(({ savedAt }) => savedAt <= time && time - savedAt < lifetime)
      const read = action(store, valid, time)
      valid.splice(limit)
      for (const { key } of recent) {
        if (!valid.some((item) => item.key === key)) {
          for (const slot of ["search", "scope", "profile"]) store.delete(slot + key)
        }
      }
      store.put(valid, "recent")
      if (active) {
        clearTimeout(timer)
        if (valid.length) {
          const oldest = Math.min(...valid.map((item) => item.savedAt))
          timer = setTimeout(prune, oldest + lifetime - time)
        }
      }
      return read
    }
    if (db) {
      try {
        return await transaction(db, change)
      } catch {
        // A restricted webview or exhausted quota must not break online searches.
        db.close()
        database = Promise.resolve(null)
      }
    }
    return change(memory, memory.get("recent").result || [])?.result
  }

  return {
    start() {
      active = true
      prune()
      return () => {
        active = false
        clearTimeout(timer)
        database?.then((db) => db?.close())
        database = undefined
      }
    },
    async read({ key, slot = "search", variant = "" }, signal) {
      signal.throwIfAborted()
      if (!online()) throw Error("Offline")
      const entry = await update((store, recent) => {
        const index = recent.findIndex((item) => item.key === key)
        if (signal.aborted || !online() || index < 0 || recent[index][slot] !== variant) return
        if (slot === "search") recent.unshift(...recent.splice(index, 1))
        return store.get(slot + key)
      })
      signal.throwIfAborted()
      if (!online()) throw Error("Offline")
      return entry
    },
    async write({ key, slot = "search", variant = "" }, result, fallback = false) {
      if (
        !online() ||
        result.supplement ||
        result.partialAuthors ||
        result.hits?.some((hit) => hit.partial)
      )
        return
      const empty =
        !result.hits?.length &&
        !result.choices?.length &&
        !result.review &&
        !result.paper &&
        !result.papers?.length
      await update((store, recent, savedAt) => {
        if (!online()) return
        const index = recent.findIndex((item) => item.key === key)
        // An authoritative empty refresh retires the old result without
        // reserving one of the five places for an empty response.
        if (empty) {
          if (recent[index]?.[slot] !== variant) return
          if (slot === "search") recent.splice(index, 1)
          else {
            delete recent[index][slot]
            store.delete(slot + key)
          }
          return
        }
        if (slot === "search") {
          if (index >= 0) recent.splice(index, 1)
          recent.unshift({ key, savedAt, search: variant })
          store.delete("scope" + key)
          store.delete("profile" + key)
        } else {
          if (index < 0) return
          recent[index][slot] = variant
        }
        store.put({ result, savedAt, fallback }, slot + key)
      })
    },
    retain(keys) {
      return update((_, recent) => {
        for (let i = recent.length - 1; i >= 0; i--) {
          if (!keys.has(recent[i].key)) recent.splice(i, 1)
        }
      })
    },
    clear() {
      return this.retain(new Set())
    },
  }
}
