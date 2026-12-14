import { useQuery } from "@tanstack/react-query";
import { getPathFromUrl } from "@/utils/signedUrlUtils";
import { PUBLIC_MEDIA_BUCKETS } from '@/lib/privateStoragePolicy';
import { DISPLAY_LINK_CACHE_MS, cachedSignedUrl, signedDisplayUrl } from '@/lib/signedUrlBatch';

const STALE_MS = DISPLAY_LINK_CACHE_MS;

/**
 * Buckets that are PUBLIC in this project: their URLs are directly usable.
 * Anything matching /object/public/<publicBucket>/ must be used as-is —
 * routing it through createSignedUrls silently breaks rendering.
 */
const PUBLIC_BUCKETS = new Set<string>(PUBLIC_MEDIA_BUCKETS);

/** Returns a directly-usable URL (no signing needed) or null if signing is required. */
function directUrl(bucket: string, urlOrPath: string): string | null {
  if (urlOrPath.startsWith("data:") || urlOrPath.startsWith("blob:")) return urlOrPath;
  if (urlOrPath.startsWith("http")) {
    // Storage URL? Public buckets are used as-is; private-bucket URLs need signing.
    const m = urlOrPath.match(/\/storage\/v1\/object\/public\/([^/]+)\//);
    if (m) return PUBLIC_BUCKETS.has(m[1]) ? urlOrPath : null;
    // Anything else (OAuth photos, already-signed URLs) is used as-is.
    return urlOrPath;
  }
  return null;
}

/**
 * Signed URL for private bucket access, cached in react-query by bucket+path
 * and batched across simultaneous mounts.
 */
export function useSecureUrl(bucket: string, urlOrPath: string | null | undefined) {
  const actualBucket = urlOrPath?.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\//)?.[1] || bucket;
  bucket = actualBucket;
  const direct = urlOrPath ? directUrl(bucket, urlOrPath) : null;
  const path = urlOrPath && !direct ? getPathFromUrl(urlOrPath, bucket) : "";
  const q = useQuery({
    queryKey: ["signed-url", bucket, path],
    enabled: !!path,
    staleTime: STALE_MS,
    gcTime: STALE_MS,
    initialData: () => (path ? cachedSignedUrl(bucket, path) ?? undefined : undefined),
    retry: 1,
    refetchOnWindowFocus: false,
    queryFn: () => signedDisplayUrl(bucket, path),
  });

  if (direct) return { url: direct, loading: false, error: null as string | null };
  return {
    url: q.data ?? null,
    loading: !!path && q.isLoading,
    error: q.error ? (q.error as Error).message : null,
  };
}
