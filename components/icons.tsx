// 絵文字を使わないための最小限のインラインSVGアイコン集。
// 追加依存 (アイコンライブラリ) なしで、currentColor によりテーマ (ライト/ダーク) に
// 自動追従する。24x24 viewBox / ストローク統一の簡易アイコンセット。
import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const defaults: IconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  width: "1em",
  height: "1em",
  "aria-hidden": true,
};

export function DashboardIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props}>
      <rect x="3" y="3" width="7" height="9" rx="1" />
      <rect x="14" y="3" width="7" height="5" rx="1" />
      <rect x="14" y="12" width="7" height="9" rx="1" />
      <rect x="3" y="16" width="7" height="5" rx="1" />
    </svg>
  );
}

export function IncidentIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props}>
      <path d="M12 3 L21.5 19.5 H2.5 Z" />
      <line x1="12" y1="9.5" x2="12" y2="13.5" />
      <circle cx="12" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props}>
      <path d="M6 9a6 6 0 0 1 12 0c0 4.2 1.4 5.8 2 6.4H4c0.6-0.6 2-2.2 2-6.4Z" />
      <path d="M9.8 19.5a2.3 2.3 0 0 0 4.4 0" />
    </svg>
  );
}

export function HostIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props}>
      <rect x="3" y="4.5" width="18" height="12" rx="1.2" />
      <line x1="8" y1="20" x2="16" y2="20" />
      <line x1="12" y1="16.5" x2="12" y2="20" />
    </svg>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props}>
      <path d="M12 3 L19.5 6 V11 C19.5 16 16 19.7 12 21 C8 19.7 4.5 16 4.5 11 V6 Z" />
    </svg>
  );
}

export function TriageIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props}>
      <circle cx="10.5" cy="10.5" r="6.2" />
      <line x1="15.3" y1="15.3" x2="20.5" y2="20.5" />
    </svg>
  );
}

export function AgentIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props}>
      <rect x="5" y="8.5" width="14" height="10" rx="2" />
      <line x1="12" y1="4.5" x2="12" y2="8.5" />
      <circle cx="12" cy="3.2" r="1" fill="currentColor" stroke="none" />
      <circle cx="9" cy="13.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="13.5" r="1" fill="currentColor" stroke="none" />
      <line x1="9" y1="17" x2="15" y2="17" />
    </svg>
  );
}

export function ReportIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props}>
      <path d="M7 3h6.5L18 7.5V21H7Z" />
      <path d="M13.5 3v4.5H18" />
      <line x1="9.3" y1="12" x2="15.7" y2="12" />
      <line x1="9.3" y1="15.5" x2="15.7" y2="15.5" />
      <line x1="9.3" y1="19" x2="13" y2="19" />
    </svg>
  );
}

/** LLM推論エージェントであることを示すマーカー (旧: ✦絵文字)。 */
export function SparkleIcon(props: IconProps) {
  return (
    <svg {...defaults} {...props} fill="currentColor" stroke="none">
      <path d="M12 2.5 L13.7 9.3 L20.5 11 L13.7 12.7 L12 19.5 L10.3 12.7 L3.5 11 L10.3 9.3 Z" />
    </svg>
  );
}
