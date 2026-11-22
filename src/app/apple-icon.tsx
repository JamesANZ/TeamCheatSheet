import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0F5243",
        borderRadius: 42,
        position: "relative",
      }}
    >
      {/* Back offset card */}
      <div
        style={{
          position: "absolute",
          left: 38,
          top: 36,
          width: 76,
          height: 94,
          borderRadius: 14,
          background: "rgba(124, 224, 195, 0.32)",
          display: "flex",
        }}
      />
      {/* Front Skill Card */}
      <div
        style={{
          position: "absolute",
          left: 54,
          top: 52,
          width: 80,
          height: 92,
          borderRadius: 14,
          background: "#FAF9F6",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          paddingLeft: 16,
          gap: 12,
        }}
      >
        <div
          style={{
            width: 48,
            height: 11,
            borderRadius: 6,
            background: "#0F5243",
          }}
        />
        <div
          style={{
            width: 34,
            height: 11,
            borderRadius: 6,
            background: "rgba(15, 82, 67, 0.55)",
          }}
        />
      </div>
      {/* Terracotta connector dot */}
      <div
        style={{
          position: "absolute",
          right: 32,
          top: 32,
          width: 34,
          height: 34,
          borderRadius: 999,
          background: "#E06338",
          border: "6px solid #0F5243",
          display: "flex",
        }}
      />
    </div>,
    {
      ...size,
    },
  );
}
