/** 与插件列表图标一致的饼干：缺口表示旧端口 Cookie 已被清掉。 */
export function CookieIcon({ size = 16, active = false }: { size?: number; active?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', opacity: active ? 1 : 0.72 }}
    >
      <path
        d="M15.5 3.7A9 9 0 1 0 20.3 8.5 4.5 4.5 0 0 1 15.5 3.7Z"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinejoin="round"
      />
      <g fill="currentColor">
        <circle cx={8.9} cy={9.2} r={1.25} />
        <circle cx={14} cy={11.8} r={1.25} />
        <circle cx={9.6} cy={15} r={1.25} />
        <circle cx={14.3} cy={16.2} r={1.05} />
      </g>
    </svg>
  )
}
