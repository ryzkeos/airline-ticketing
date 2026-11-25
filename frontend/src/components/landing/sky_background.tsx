/** a decorative sky with clouds and airplanes that cross the screen. it is hidden from screen readers. */
const PLANES = [
  { top: "14%", size: "7rem", duration: "26s", delay: "-4s" },
  { top: "34%", size: "4.5rem", duration: "38s", delay: "-20s" },
  { top: "58%", size: "9rem", duration: "32s", delay: "-12s" },
  { top: "78%", size: "5.5rem", duration: "44s", delay: "-30s" },
];
const CLOUDS = [
  { top: "8%", size: "9rem", duration: "90s", delay: "-10s" },
  { top: "44%", size: "12rem", duration: "120s", delay: "-60s" },
  { top: "70%", size: "8rem", duration: "100s", delay: "-35s" },
];

function Plane() {
  return (
    <svg viewBox="0 0 100 40" fill="currentColor" focusable="false">
      <path d="M5 20C5 16 20 14 60 14H85C95 14 98 18 98 20C98 22 95 26 85 26H60C20 26 5 24 5 20Z" />
      <path d="M48 20L28 2H40L72 20Z" />
      <path d="M48 20L28 38H40L72 20Z" />
      <path d="M10 20L2 8H10L24 17Z" />
    </svg>
  );
}

function Cloud() {
  return (
    <svg viewBox="0 0 120 50" fill="currentColor" focusable="false">
      <path d="M20 44C9 44 3 37 3 30C3 22 10 17 18 18C20 8 30 2 42 4C50 -1 66 1 70 12C80 8 92 14 92 24C104 22 116 30 114 38C113 42 109 44 104 44Z" />
    </svg>
  );
}

export function SkyBackground() {
  return (
    <div className="sky" aria-hidden="true">
      {CLOUDS.map((cloud, index) => (
        <span key={`cloud_${index}`} className="sky_cloud" style={{ top: cloud.top, width: cloud.size, animationDuration: cloud.duration, animationDelay: cloud.delay }}>
          <Cloud />
        </span>
      ))}
      {PLANES.map((plane, index) => (
        <span key={`plane_${index}`} className="sky_plane" style={{ top: plane.top, width: plane.size, animationDuration: plane.duration, animationDelay: plane.delay }}>
          <Plane />
        </span>
      ))}
    </div>
  );
}
