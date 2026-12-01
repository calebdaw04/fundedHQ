import { ImageResponse } from "next/og";

export const alt = "FundedHQ — Every prop firm. Every account. One dashboard.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#090B10",
          color: "#F8FAFC",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 40, fontWeight: 600 }}>
          <svg width="64" height="64" viewBox="0 0 32 32">
            <rect x="1" y="1" width="30" height="30" rx="7" fill="#11151D" stroke="#252B36" strokeWidth="1.25" />
            <rect x="8" y="7.5" width="3.6" height="17" rx="1.8" fill="#F8FAFC" />
            <rect x="20.4" y="7.5" width="3.6" height="17" rx="1.8" fill="#F8FAFC" />
            <path d="M11.6 18.6 20.4 13.4" stroke="#34D399" strokeWidth="3.2" strokeLinecap="round" />
          </svg>
          <div style={{ display: "flex" }}>
            Funded<span style={{ color: "#34D399" }}>HQ</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 68, fontWeight: 600, lineHeight: 1.05, letterSpacing: -1.5 }}>
            Every prop firm. Every account. One dashboard.
          </div>
          <div style={{ marginTop: 24, fontSize: 30, color: "#94A3B8" }}>Manage every account. Master every rule.</div>
        </div>
        <div style={{ display: "flex", height: 6, width: 220, background: "#34D399", borderRadius: 3 }} />
      </div>
    ),
    size,
  );
}
