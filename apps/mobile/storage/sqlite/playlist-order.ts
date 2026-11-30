export function getOrderedPlaylistDetails<T extends { id?: number }>(
  tracks: T[],
  orderedTrackIds: readonly number[],
): T[] {
  const tracksById = new Map(tracks.map(track => [track.id, track]));
  if (orderedTrackIds.length !== tracks.length || new Set(orderedTrackIds).size !== tracks.length) {
    throw new Error("Playlist tracks changed before reordering");
  }

  return orderedTrackIds.map(id => {
    const track = tracksById.get(id);
    if (!track) {
      throw new Error("Playlist tracks changed before reordering");
    }
    return track;
  });
}
