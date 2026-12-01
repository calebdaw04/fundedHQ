import { ImageResponse } from "next/og";

export const alt = "FundedOS — Every prop firm. Every account. One dashboard.";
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
        <div style={{ display: "flex", fontSize: 36, fontWeight: 600 }}>
          Funded<span style={{ color: "#34D399" }}>OS</span>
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
