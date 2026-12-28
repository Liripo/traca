// A compact illustration of research paths branching and meeting again.
export function Field() {
  return (
    <svg className="research-paths" viewBox="0 0 300 112" aria-hidden="true" fill="none">
      <g stroke="currentColor" strokeWidth="1.25" strokeLinecap="round">
        <path d="M16 68H52C87 68 90 23 131 23H172C208 23 214 53 242 53H285" />
        <path d="M52 68H115C158 68 161 95 198 95H260" />
        <path d="M96 12C96 46 128 52 154 52H192C224 52 227 13 255 13H286" />
        <path d="M17 96H69C102 96 119 52 154 52M172 23C216 23 205 95 260 95" />
      </g>
      <g fill="var(--traca-background)" stroke="currentColor" strokeWidth="1.5">
        <circle cx="198" cy="95" r="4" />
        <circle cx="286" cy="13" r="3" />
      </g>
      <path d="M16 68H52C87 68 90 23 131 23H172" stroke="var(--traca-steel)" strokeWidth="1.6" />
      <g fill="var(--traca-steel)">
        <circle cx="52" cy="68" r="5" />
        <circle cx="172" cy="23" r="5" />
        <circle cx="260" cy="95" r="3" />
      </g>
      <circle cx="154" cy="52" r="7" fill="var(--traca-red)" />
    </svg>
  )
}
