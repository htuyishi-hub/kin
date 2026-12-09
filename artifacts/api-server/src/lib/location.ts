// Location is optional context, not a country gate. Exact coordinates are used only
// for distance calculations; the UI displays a general area label unless a member
// chooses to add a town, city, or neighbourhood to their profile.
export function isValidCoordinates(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function getLocationAreaLabel(_lat: number, _lng: number): string {
  return "Your area";
}
