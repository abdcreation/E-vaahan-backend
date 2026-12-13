import { BadGatewayException, Controller, Get, Logger, NotFoundException, Param, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { IsIn, IsNumber, Max, Min } from 'class-validator';

/**
 * Nearby places with Google ratings and reviews (Places API, New).
 * The key stays on the server. Without GOOGLE_MAPS_API_KEY the app says so and the site uses its free place list.
 * Results are passed through and never stored, as Google's terms require.
 */
const GOOGLE = 'https://places.googleapis.com/v1';

// The client picks a category, never the search text, so the key cannot be used for other searches.
const SEARCHES: Record<string, string> = {
  fuel: 'fuel station', ev: 'EV charging station', toll: 'toll plaza', dhaba: 'dhaba', stay: 'hotel', parking: 'parking',
  puc: 'PUC pollution testing centre', rto: 'Regional Transport Office', hosp: 'hospital', police: 'police station',
  tow: 'vehicle towing service', garage: 'car repair garage', tyre: 'tyre shop', wash: 'car wash', weigh: 'weighbridge', parts: 'auto spare parts shop',
};

class NearbyDto {
  @IsIn(Object.keys(SEARCHES)) category: string;
  @Type(() => Number) @IsNumber() @Min(-90) @Max(90) lat: number;
  @Type(() => Number) @IsNumber() @Min(-180) @Max(180) lng: number;
}

@Controller('places')
export class PlacesController {
  private log = new Logger('Places');

  private async google(path: string, fields: string, body?: unknown): Promise<any> {
    const res = await fetch(GOOGLE + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Goog-Api-Key': process.env.GOOGLE_MAPS_API_KEY!, 'X-Goog-FieldMask': fields, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!res?.ok) {
      this.log.warn(`Google Places answered ${res?.status ?? 'nothing'}`);
      throw new BadGatewayException('Google ratings are not available right now.');
    }
    return res.json();
  }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('nearby')
  async nearby(@Query() q: NearbyDto) {
    if (!process.env.GOOGLE_MAPS_API_KEY) return { google: false, places: [] };
    const fields = ['id', 'displayName', 'location', 'shortFormattedAddress', 'rating', 'userRatingCount', 'currentOpeningHours.openNow'];
    const data = await this.google('/places:searchText', fields.map((f) => 'places.' + f).join(','), {
      textQuery: SEARCHES[q.category],
      rankPreference: 'DISTANCE',
      pageSize: 10,
      locationBias: { circle: { center: { latitude: q.lat, longitude: q.lng }, radius: 10_000 } },
    });
    return {
      google: true,
      places: (data.places ?? []).map((p: any) => ({
        id: p.id,
        name: p.displayName?.text ?? '',
        address: p.shortFormattedAddress ?? '',
        lat: p.location.latitude,
        lng: p.location.longitude,
        rating: p.rating ?? null,
        ratings: p.userRatingCount ?? 0,
        openNow: p.currentOpeningHours?.openNow ?? null,
      })),
    };
  }

  /** Phone, opening hours and reviews, asked for one place at a time: review text is the costliest field. */
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get(':id/details')
  async details(@Param('id') id: string) {
    if (!process.env.GOOGLE_MAPS_API_KEY || !/^[\w-]{10,200}$/.test(id)) throw new NotFoundException('No details for this place.');
    const data = await this.google(`/places/${id}`, 'nationalPhoneNumber,regularOpeningHours.weekdayDescriptions,reviews');
    return {
      phone: data.nationalPhoneNumber ?? '',
      hours: data.regularOpeningHours?.weekdayDescriptions ?? [],
      reviews: (data.reviews ?? []).map((r: any) => ({
        author: r.authorAttribution?.displayName ?? 'Google user',
        rating: r.rating ?? null,
        when: r.relativePublishTimeDescription ?? '',
        text: r.text?.text ?? '',
      })),
    };
  }
}
