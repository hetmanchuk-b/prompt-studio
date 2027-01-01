import type { CatalogPreferences } from "../../shared/catalog-preferences.js";
import { useProfilePreferences } from "../use-profile-preferences.js";

export function useCatalogPreferences(shown: boolean) {
  return useProfilePreferences<CatalogPreferences>(
    "/api/preferences/catalog",
    shown,
  );
}
