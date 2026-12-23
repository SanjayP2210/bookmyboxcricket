import type {
  ApplyWebsiteTemplateInput,
  BusinessWebsiteDto,
  PublicWebsiteDto,
  RegisterWebsiteMediaInput,
  ReorderWebsiteMediaInput,
  UpdateWebsiteInput,
  UpdateWebsiteMediaInput,
  WebsiteMediaDto,
  WebsiteMediaType,
  WebsiteMediaDuplicateDto,
  WebsiteUploadSignatureDto,
} from '@bookmyboxcricket/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client';
import { fileFingerprint, mediaContentType, titleFromFileName, uploadToCloudinary } from './cloudinary-upload';

/**
 * The session business's website. Switching business clears the whole query cache, so these keys need no business
 * ID; the API reads the business from the session and the browser never sends one.
 */
export const websiteKeys = {
  detail: ['website', 'detail'] as const,
  media: ['website', 'media'] as const,
  preview: ['website', 'preview'] as const,
};

const BASE = '/business/website';
const mediaPath = (id: string) => `${BASE}/media/${encodeURIComponent(id)}`;

export function useWebsite() {
  return useQuery({
    queryKey: websiteKeys.detail,
    queryFn: ({ signal }) => apiRequest<BusinessWebsiteDto>(BASE, { signal }),
  });
}

/** Saves the draft. The API never touches the published copy. */
export function useUpdateWebsite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateWebsiteInput) => apiRequest<BusinessWebsiteDto>(BASE, { method: 'PUT', body: input }),
    onSuccess: (website) => queryClient.setQueryData(websiteKeys.detail, website),
  });
}

/**
 * Switches the draft to another template. Only the template changes on the server: content, images and sections are
 * kept, and nothing is published. The preview is refetched so it shows the new design.
 */
export function useApplyTemplate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ApplyWebsiteTemplateInput) => apiRequest<BusinessWebsiteDto>(`${BASE}/template`, { method: 'PUT', body: input }),
    onSuccess: (website) => {
      queryClient.setQueryData(websiteKeys.detail, website);
      void queryClient.invalidateQueries({ queryKey: websiteKeys.preview });
    },
  });
}

/** The saved draft as the public page would show it. Always fetched fresh: the API never caches it either. */
export function useWebsitePreview() {
  return useQuery({
    queryKey: websiteKeys.preview,
    queryFn: ({ signal }) => apiRequest<PublicWebsiteDto>(`${BASE}/preview`, { signal }),
    staleTime: 0,
    gcTime: 0,
  });
}

function usePublishingChange(action: 'publish' | 'unpublish') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<BusinessWebsiteDto>(`${BASE}/${action}`, { method: 'POST' }),
    onSuccess: (website) => {
      queryClient.setQueryData(websiteKeys.detail, website);
      // A public page of this business opened in this browser must show the new state, not a cached copy.
      void queryClient.invalidateQueries({ queryKey: ['public-website', website.slug] });
      // Publishing deletes images that were kept only for the previous live version.
      void queryClient.invalidateQueries({ queryKey: websiteKeys.media });
    },
  });
}

/** Replaces the live website with the saved draft. Nothing else changes what visitors see. */
export const usePublishWebsite = () => usePublishingChange('publish');

/** Takes the website offline. The content, the images and the last published version are all kept. */
export const useUnpublishWebsite = () => usePublishingChange('unpublish');

export function useWebsiteMedia() {
  return useQuery({
    queryKey: websiteKeys.media,
    queryFn: ({ signal }) => apiRequest<WebsiteMediaDto[]>(`${BASE}/media`, { signal }),
  });
}

/**
 * After any change to the library. The website itself is refreshed too: whether it has changes that are not live yet depends
 * on the library (a gallery image added, a video's title edited), and only the website says so. Unsaved edits on the page
 * are kept: the draft is page state, not a copy of the server's.
 */
function useMediaChanged() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: websiteKeys.media });
    void queryClient.invalidateQueries({ queryKey: websiteKeys.detail });
  };
}

export function useUpdateMedia() {
  const onChanged = useMediaChanged();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateWebsiteMediaInput & { id: string }) =>
      apiRequest<WebsiteMediaDto>(mediaPath(id), { method: 'PATCH', body: input }),
    onSuccess: onChanged,
  });
}

export function useDeleteMedia() {
  const onChanged = useMediaChanged();
  return useMutation({
    mutationFn: (id: string) => apiRequest<{ deleted: true; retained: boolean }>(mediaPath(id), { method: 'DELETE' }),
    onSuccess: onChanged,
  });
}

export function useReorderMedia() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ReorderWebsiteMediaInput) =>
      apiRequest<WebsiteMediaDto[]>(`${BASE}/media/reorder`, { method: 'PUT', body: input }),
    onSuccess: (media) => queryClient.setQueryData(websiteKeys.media, media),
    // The gallery may have changed elsewhere: show what the server has.
    onError: () => void queryClient.invalidateQueries({ queryKey: websiteKeys.media }),
  });
}

interface UploadInput {
  file: File;
  type: WebsiteMediaType;
  onProgress?: (percent: number) => void;
}

/** The image or video, and whether it was already in the library (so nothing was uploaded). */
export interface UploadResult {
  media: WebsiteMediaDto;
  reused: boolean;
}

/**
 * One image or video, end to end: fingerprint the file and reuse the business's own copy if it already has one, otherwise ask the
 * API to sign an upload for this website's folder, send the file straight to Cloudinary, then have the API verify and
 * register it. The API secret never reaches the browser. Nothing is retried automatically: a failed upload is only
 * retried by the person choosing the file again.
 */
export function useUploadWebsiteMedia() {
  const onChanged = useMediaChanged();
  return useMutation({
    mutationFn: async ({ file, type, onProgress }: UploadInput): Promise<UploadResult> => {
      const sourceSha256 = await fileFingerprint(file);
      if (sourceSha256) {
        const existing = await apiRequest<WebsiteMediaDuplicateDto>(`${BASE}/media/check-duplicate`, {
          method: 'POST',
          body: { type, sha256: sourceSha256, bytes: file.size },
        });
        if (existing.duplicate) {
          onProgress?.(100);
          return { media: existing.duplicate, reused: true };
        }
      }
      const contentType = mediaContentType(file);
      const signature = await apiRequest<WebsiteUploadSignatureDto>(`${BASE}/media/upload-signature`, {
        method: 'POST',
        body: { type, ...(contentType ? { contentType } : {}), sizeBytes: file.size },
      });
      const publicId = await uploadToCloudinary(file, signature, onProgress);
      const input: RegisterWebsiteMediaInput = {
        type,
        publicId,
        // A video starts with its file name as the title, so the library and the page never show an unnamed video.
        altText: type === 'VIDEO' ? titleFromFileName(file.name) : null,
        caption: null,
        ...(sourceSha256 ? { sourceSha256, sourceBytes: file.size } : {}),
      };
      const media = await apiRequest<WebsiteMediaDto>(`${BASE}/media`, { method: 'POST', body: input });
      return { media, reused: false };
    },
    onSettled: onChanged,
  });
}
