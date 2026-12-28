import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { TableHead } from "./ui/table"

export function SortHead({ current, desc, onSort, children, className = "" }) {
  const Icon = current ? (desc ? ArrowDown : ArrowUp) : ArrowUpDown
  return (
    <TableHead
      scope="col"
      className={className}
      aria-sort={current ? (desc ? "descending" : "ascending") : "none"}
    >
      <button type="button" onClick={onSort}>
        {children} <Icon size={13} aria-hidden="true" />
      </button>
    </TableHead>
  )
}
