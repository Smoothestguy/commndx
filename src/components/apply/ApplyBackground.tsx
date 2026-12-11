import hero1600 from "@/assets/apply/job-site-hero-1600.webp.asset.json";
import hero900 from "@/assets/apply/job-site-hero-900.webp.asset.json";

// 24px blurred preview, inlined so the screen never flashes empty while the photo loads.
const PLACEHOLDER = "data:image/webp;base64,UklGRlwAAABXRUJQVlA4IFAAAACwAwCdASoYAAkAPu1orU2ppqSiMAgBMB2JQBadAwjPhgm180OlAAD+dSM9czflNUiTeVbMSymSTdYPSWPARO2B4AfcNy5PvFWpf/qS7If+AA==";

/**
 * The company photo frozen behind the apply flow: a fixed, full-viewport layer the content scrolls over.
 * Never `background-attachment: fixed` (iOS ignores or repaints it); a `position: fixed` layer sized with
 * 100dvh stays put while the phone's address bar shows and hides.
 * The photo is a wide panorama (1600x585), too small to cover a whole screen without blowing up. So the
 * viewport is filled with a blurred, darkened copy, and the sharp photo sits on top at a size close to its
 * own (about 44% of a phone screen, half a tablet, full width on desktop), fading into the blur below.
 * Crops: phones centre the right-hand worker's vest, tablets sit between, desktop is centred.
 * A template's own background, when staff set one, replaces the photo and covers the screen.
 */
export function ApplyBackground({ customUrl }: { customUrl?: string }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 z-0 h-[100dvh] overflow-hidden bg-[#0e1418]" data-testid="apply-background">
      {customUrl ? (
        <img src={customUrl} alt="" decoding="async" className="absolute inset-0 h-full w-full object-cover" data-testid="apply-custom-background" />
      ) : (
        <>
          <img src={PLACEHOLDER} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover blur-2xl" />
          <img src={hero900.url} alt="" decoding="async" className="absolute inset-0 h-full w-full scale-125 object-cover object-[80%_center] blur-2xl md:object-[62%_center] lg:object-center" />
          <div className="absolute inset-0 bg-[#0e1418]/60" />
          <img
            src={hero1600.url}
            srcSet={`${hero900.url} 900w, ${hero1600.url} 1600w`}
            sizes="(min-width: 1024px) 100vw, (min-width: 768px) 150vw, 280vw"
            alt=""
            width={1600}
            height={585}
            decoding="async"
            {...{ fetchpriority: "high" }}
            data-testid="apply-hero-photo"
            className="absolute inset-x-0 top-0 h-[44dvh] max-h-[26rem] w-full object-cover object-[80%_center] [mask-image:linear-gradient(to_bottom,black_62%,transparent)] md:h-[50dvh] md:max-h-[40rem] md:object-[62%_center] lg:h-[min(100dvh,42vw)] lg:max-h-none lg:object-center"
          />
        </>
      )}
      {/* Dim at the top for the white header text, lighter over the photo, darker below where the card scrolls. */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/55 to-black/75" />
    </div>
  );
}

/** The job card starts under the photo band instead of covering it, on every screen size. */
export function ApplyBandSpacer() {
  return <div aria-hidden className="h-24 sm:h-40 lg:h-56" data-testid="apply-band-spacer" />;
}
