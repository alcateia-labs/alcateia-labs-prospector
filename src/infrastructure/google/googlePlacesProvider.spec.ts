import { describe, expect, it, vi } from "vitest";
import { GooglePlacesProvider } from "./googlePlacesProvider.js";

describe("GooglePlacesProvider", () => {
  it("maps Google Places API (New) payload to domain PlaceCandidate objects", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        nextPageToken: "token-page-2",
        places: [
          {
            id: "ChIJ123",
            displayName: { text: "Odonto Max" },
            formattedAddress: "Av. Batel, 500 - Curitiba, PR",
            internationalPhoneNumber: "+55 41 99876-5432",
            rating: 3.9,
            userRatingCount: 54,
            googleMapsUri: "https://maps.google.com/?cid=999",
            businessStatus: "OPERATIONAL",
          },
        ],
      }),
    });

    const provider = new GooglePlacesProvider(
      "google-key-123",
      fetchMock as unknown as typeof fetch,
    );
    const result = await provider.searchPlaces({
      query: "Clínica Odontológica em Curitiba - PR, Brasil",
      pageToken: "token-page-1",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://places.googleapis.com/v1/places:searchText",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "X-Goog-Api-Key": "google-key-123",
        }),
      }),
    );

    expect(result).toEqual({
      nextPageToken: "token-page-2",
      places: [
        {
          placeId: "ChIJ123",
          businessName: "Odonto Max",
          formattedAddress: "Av. Batel, 500 - Curitiba, PR",
          phoneRaw: "+55 41 99876-5432",
          websiteUrl: null,
          rating: 3.9,
          reviewCount: 54,
          mapsUrl: "https://maps.google.com/?cid=999",
          businessStatus: "OPERATIONAL",
        },
      ],
    });
  });

  it("throws descriptive error when Google API returns non-200 status", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => "API key invalid",
    });

    const provider = new GooglePlacesProvider(
      "bad-key",
      fetchMock as unknown as typeof fetch,
    );
    await expect(provider.searchPlaces({ query: "Dentista" })).rejects.toThrow(
      /Google Places API failed with status 403/,
    );
  });
});
