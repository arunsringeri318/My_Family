import { MEMBER_PHOTO_DATA_URL_MAX } from '../shared/validation';

export const PROFILE_PHOTO_MAX_INPUT_BYTES = 8 * 1024 * 1024;
const PROFILE_PHOTO_SIZE = 320;
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Shrinks a chosen image to a square 320px JPEG data URL so it fits in the
 * Firestore profile document without needing Cloud Storage (Spark plan).
 */
export async function fileToProfilePhoto(file: File): Promise<string> {
  if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
    throw new Error('Choose a JPEG, PNG or WebP image.');
  }
  if (file.size > PROFILE_PHOTO_MAX_INPUT_BYTES) {
    throw new Error('That image is larger than 8 MB. Choose a smaller photo.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('We could not read that image. Try another photo.'));
      element.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = PROFILE_PHOTO_SIZE;
    canvas.height = PROFILE_PHOTO_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser could not prepare the photo.');

    const side = Math.min(image.naturalWidth, image.naturalHeight);
    if (!side) throw new Error('We could not read that image. Try another photo.');
    const sourceX = (image.naturalWidth - side) / 2;
    const sourceY = (image.naturalHeight - side) / 2;
    context.drawImage(image, sourceX, sourceY, side, side, 0, 0, PROFILE_PHOTO_SIZE, PROFILE_PHOTO_SIZE);

    for (const quality of [0.82, 0.68, 0.55, 0.42]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= MEMBER_PHOTO_DATA_URL_MAX) return dataUrl;
    }
    throw new Error('That photo is too detailed to store. Try a different image.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Returns a safe Google Maps link for a stored location value. Full http(s)
 * links are used as-is; anything else is treated as a place or address search.
 */
export function googleMapsUrl(location: string | null | undefined): string | null {
  const value = location?.trim();
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(value)}`;
}
