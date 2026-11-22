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
        flexDirection: "column",
        justifyContent: "center",
        padding: 38,
        gap: 12,
        background: "#083D3A",
        borderRadius: 40,
      }}
    >
      <div
        style={{
          width: 104,
          height: 26,
          borderRadius: 7,
          background: "#FFFFFF",
          display: "flex",
        }}
      />
      <div
        style={{
          display: "flex",
          gap: 12,
          height: 60,
        }}
      >
        <div
          style={{
            width: 44,
            height: 60,
            borderRadius: 7,
            background: "#6BE2D8",
            display: "flex",
          }}
        />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 10,
            width: 48,
          }}
        >
          <div
            style={{
              width: 48,
              height: 25,
              borderRadius: 7,
              background: "#F05A3B",
              display: "flex",
            }}
          />
          <div
            style={{
              width: 48,
              height: 25,
              borderRadius: 7,
              background: "rgba(255,255,255,0.9)",
              display: "flex",
            }}
          />
        </div>
      </div>
    </div>,
    {
      ...size,
    },
  );
}
