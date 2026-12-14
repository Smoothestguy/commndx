import { useState, useEffect } from "react";
import { getPathFromUrl } from "@/utils/signedUrlUtils";
import { signedDisplayUrl } from "@/lib/signedUrlBatch";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useOptimizedPhoto } from '@/hooks/useOptimizedPhoto';

interface SecureImageProps {
  bucket: string;
  path: string | null | undefined;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
  onLoad?: () => void;
  onError?: () => void;
}

/**
 * Component for displaying images from private storage buckets
 * Automatically fetches signed URLs for secure access
 */
export function SecureImage({ 
  bucket, 
  path, 
  alt, 
  className, 
  fallback,
  onLoad,
  onError 
}: SecureImageProps) {
  const optimized = useOptimizedPhoto(bucket, path, false);
  const imagePath = optimized.loading ? null : optimized.photo;
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    if (!imagePath) {
      setLoading(false);
      setUrl(null);
      return;
    }
    
    let cancelled = false;
    setLoading(true);
    setImageError(false);
    
    // Batched with every other picture asked for in the same moment, and remembered for the session.
    signedDisplayUrl(optimized.bucket ?? bucket, getPathFromUrl(imagePath, optimized.bucket ?? bucket))
      .then((signedUrl) => {
        if (!cancelled) {
          setUrl(signedUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setImageError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bucket, imagePath, optimized.bucket]);

  const handleLoad = () => {
    onLoad?.();
  };

  const handleError = () => {
    setImageError(true);
    onError?.();
  };

  if (loading) {
    return <Skeleton className={cn("rounded", className)} />;
  }

  if (!url || imageError) {
    return <>{fallback}</> || null;
  }
  
  return (
    <img 
      src={url} 
      alt={alt} 
      loading="lazy"
      decoding="async"
      className={className}
      onLoad={handleLoad}
      onError={handleError}
    />
  );
}
