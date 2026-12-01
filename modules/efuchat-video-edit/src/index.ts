import { requireOptionalNativeModule } from 'expo';

export type VideoFilter = 'normal' | 'bright' | 'warm' | 'cool' | 'mono' | 'vivid' | 'fade' | 'night';
export type VideoEdit = {
  startMs?: number;
  endMs?: number;
  /** 0..1 of the picture as shown */
  crop?: { left: number; top: number; right: number; bottom: number };
  /** clockwise degrees */
  rotate?: 0 | 90 | 180 | 270;
  filter?: VideoFilter;
};
export type VideoInfo = { width: number; height: number; rotation: number; durationMs: number };

type Native = {
  info(uri: string): Promise<VideoInfo>;
  edit(uri: string, options: VideoEdit): Promise<string>;
  cancel(): boolean;
  addListener(event: 'onProgress', fn: (e: { progress: number }) => void): { remove(): void };
};

const native = requireOptionalNativeModule<Native>('EfuchatVideoEdit');

/** True when this build can edit videos (Android builds with the module). */
export const canEditVideo = !!native;

export async function videoInfo(uri: string): Promise<VideoInfo | null> {
  try {
    return native ? await native.info(uri) : null;
  } catch {
    return null;
  }
}

/** Makes the edited copy; returns its file uri. `onProgress` gets 0 to 1. */
export async function editVideo(uri: string, options: VideoEdit, onProgress?: (p: number) => void): Promise<string> {
  if (!native) throw new Error('Video editing is not available in this build');
  const sub = onProgress ? native.addListener('onProgress', (e) => onProgress(e.progress)) : null;
  try {
    return await native.edit(uri, options);
  } finally {
    sub?.remove();
  }
}

export function cancelVideoEdit() {
  try {
    native?.cancel();
  } catch {}
}

/** Whether a set of edits changes anything (if not, upload the original). */
export function hasEdits(e: VideoEdit, durationMs: number) {
  return (
    (e.startMs ?? 0) > 50 ||
    (e.endMs != null && e.endMs < durationMs - 50) ||
    !!e.rotate ||
    (!!e.filter && e.filter !== 'normal') ||
    (!!e.crop && (e.crop.left > 0.001 || e.crop.top > 0.001 || e.crop.right < 0.999 || e.crop.bottom < 0.999))
  );
}
