import type {
  DiscoveryPageResult,
  LeadDiscoveryPort,
} from "../../domain/ports/ports.js";
import type { PlaceCandidate } from "../../domain/entities/types.js";

interface GooglePlacesApiPlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  businessStatus?: string;
}

interface GooglePlacesTextSearchResponse {
  places?: GooglePlacesApiPlace[];
  nextPageToken?: string;
}

const PLACES_FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.nationalPhoneNumber",
  "places.internationalPhoneNumber",
  "places.websiteUri",
  "places.rating",
  "places.userRatingCount",
  "places.googleMapsUri",
  "places.businessStatus",
  "nextPageToken",
].join(",");

export class GooglePlacesProvider implements LeadDiscoveryPort {
  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async searchPlaces(params: {
    query: string;
    pageToken?: string | null;
  }): Promise<DiscoveryPageResult> {
    const body: Record<string, unknown> = {
      textQuery: params.query,
      languageCode: "pt-BR",
      regionCode: "BR",
      pageSize: 20,
    };

    if (params.pageToken) {
      body.pageToken = params.pageToken;
    }

    const response = await this.fetchFn(
      "https://places.googleapis.com/v1/places:searchText",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": PLACES_FIELD_MASK,
        },
        body: JSON.stringify(body),
      },
    );

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(
        `Google Places API failed with status ${response.status}: ${errorText.slice(0, 300)}`,
      );
    }

    const payload = (await response.json()) as GooglePlacesTextSearchResponse;
    const rawPlaces = payload.places ?? [];

    const places: PlaceCandidate[] = rawPlaces
      .filter((item): item is GooglePlacesApiPlace & { id: string } =>
        Boolean(item.id),
      )
      .map((item) => ({
        placeId: item.id,
        businessName: item.displayName?.text?.trim() || "Empresa sem nome",
        formattedAddress: item.formattedAddress ?? null,
        phoneRaw:
          item.internationalPhoneNumber ?? item.nationalPhoneNumber ?? null,
        websiteUrl: item.websiteUri ?? null,
        rating: typeof item.rating === "number" ? item.rating : null,
        reviewCount:
          typeof item.userRatingCount === "number" ? item.userRatingCount : 0,
        mapsUrl: item.googleMapsUri ?? null,
        businessStatus: item.businessStatus ?? "OPERATIONAL",
      }));

    return {
      places,
      nextPageToken: payload.nextPageToken ?? null,
    };
  }
}
