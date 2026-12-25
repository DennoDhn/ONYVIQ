import type { PortraitId } from '../../domain/types';
/** Portraits belong to fictional demo people only. Real accounts show a monogram. */
export const portraitFor = (_id: PortraitId, _size: number): { src: string; srcSet: string } | undefined => undefined;
