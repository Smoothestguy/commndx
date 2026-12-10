import hero1600 from "@/assets/apply/job-site-hero-1600.webp.asset.json";
import hero900 from "@/assets/apply/job-site-hero-900.webp.asset.json";

// 24px blurred preview, inlined so the page never flashes an empty background while the photo loads.
const PLACEHOLDER = "data:image/webp;base64,UklGRlwAAABXRUJQVlA4IFAAAACwAwCdASoYAAkAPu1orU2ppqSiMAgBMB2JQBadAwjPhgm180OlAAD+dSM9czflNUiTeVbMSymSTdYPSWPARO2B4AfcNy5PvFWpf/qS7If+AA==";

/**
 * Full-bleed company photo behind the apply flow with a dark gradient so text keeps AA contrast.
 * It loads at low priority after the text; phones get the 900px file. A template's own background, when
 * staff set one, replaces the photo.
 */
export function ApplyBackground({ customUrl }: { customUrl?: string }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#0e1418]">
      <img src={PLACEHOLDER} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover blur-2xl" />
      <img
        src={customUrl || hero1600.url}
        srcSet={customUrl ? undefined : `${hero900.url} 900w, ${hero1600.url} 1600w`}
        sizes="100vw"
        alt=""
        decoding="async"
        {...{ fetchpriority: "low" }}
        className="absolute inset-0 h-full w-full object-cover object-[72%_center]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-black/70 to-black/85" />
    </div>
  );
}
