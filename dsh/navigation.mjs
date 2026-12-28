// Position zero is the search page. Keep the pages ahead of the cursor
// until a successful navigation opens a new branch.
export const initialNavigation = { pages: [], index: 0 }

export function navigate(state, action) {
  const { pages, index } = state
  switch (action.type) {
    case "move":
      return { pages, index: Math.max(0, Math.min(action.index, pages.length)) }
    case "open": {
      const end = action.replace && index ? index - 1 : index
      const next = [...pages.slice(Math.max(0, end - 15), end), action.page]
      return { pages: next, index: next.length }
    }
    case "edit": {
      const current = pages[index - 1]
      if (!current || (action.supplement && current.supplement !== action.supplement)) return state
      const next = pages.slice()
      next[index - 1] = { ...current, ...action.changes }
      return { pages: next, index }
    }
    default:
      return state
  }
}
