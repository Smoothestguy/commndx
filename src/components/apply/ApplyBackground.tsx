import hero1600 from "@/assets/apply/job-site-hero-1600.webp.asset.json";
import hero900 from "@/assets/apply/job-site-hero-900.webp.asset.json";

// 24px blurred preview, inlined so the band never flashes empty while the photo loads.
const PLACEHOLDER = "data:image/webp;base64,UklGRlwAAABXRUJQVlA4IFAAAACwAwCdASoYAAkAPu1orU2ppqSiMAgBMB2JQBadAwjPhgm180OlAAD+dSM9czflNUiTeVbMSymSTdYPSWPARO2B4AfcNy5PvFWpf/qS7If+AA==";

/**
 * The company photo as a contained band across the top of the apply flow, on a solid dark page.
 * The photo is a wide panorama (1600x585). Stretching it over a whole phone screen blew one hard hat up to
 * fill the display and looked blurry, so it is never scaled past its own height: about 16:9 on phones (both
 * workers and the skyline stay in frame), taller on tablets and desktop, fading into the page colour.
 * It scrolls with the page (no fixed backgrounds, which iOS handles badly). Phones get a file sharp enough
 * for 3x screens through srcset. A template's own background, when staff set one, replaces the photo.
 */
export function ApplyBackground({ customUrl }: { customUrl?: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden bg-[#0e1418]" data-testid="apply-background">
      <div className="relative h-56 w-full overflow-hidden sm:h-72 lg:h-[22rem]" data-testid="apply-hero-band">
        <img src={PLACEHOLDER} alt="" className="absolute inset-0 h-full w-full scale-110 object-cover blur-xl" />
        <img
          src={customUrl || hero1600.url}
          srcSet={customUrl ? undefined : `${hero900.url} 900w, ${hero1600.url} 1600w`}
          sizes="100vw"
          alt=""
          width={1600}
          height={585}
          decoding="async"
          {...{ fetchpriority: "high" }}
          className="absolute inset-0 h-full w-full object-cover object-[80%_center] lg:object-[center_35%]"
        />
        {/* Dim at the top for the white header text, clear in the middle, then fades into the page. */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/75 via-black/30 to-[#0e1418]" />
      </div>
    </div>
  );
}

/** The job card starts under the photo band instead of covering it, on every screen size. */
export function ApplyBandSpacer() {
  return <div aria-hidden className="h-24 sm:h-40 lg:h-56" data-testid="apply-band-spacer" />;
}
