"use client";

import { useState } from "react";
import Link from "next/link";
import { TOTE_BUSINESS_ROOT_DOMAIN, citySlugSuggestions, splitCity, suggestSlug, titleCase } from "@/lib/tote-business";

/**
 * The hero: type your city, watch your booking site's address appear. The
 * "Claim" link carries the city into signup.
 */
export default function AddressBuilder() {
  const [city, setCity] = useState("");
  // "Austin, TX" is Austin: the state only settles which one
  const place = splitCity(city);
  const slug = citySlugSuggestions(place.city, place.state)[0] || suggestSlug(place.city) || "yourcity";
  const name = place.city ? `Storage Network ${titleCase(place.city)}` : "Storage Network Your City";

  return (
    <div className="mt-10 max-w-3xl">
      <label htmlFor="rentals-city" className="block text-lg font-semibold text-[#C3CEDD]">
        Where do you deliver?
      </label>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <input
          id="rentals-city"
          value={city}
          onChange={(e) => setCity(e.target.value.slice(0, 40))}
          placeholder="Your city"
          autoComplete="address-level2"
          className="min-h-14 flex-1 rounded-xl border-2 border-[#2A3D5E] bg-[#15243A] px-4 text-xl font-semibold text-white outline-none placeholder:text-[#7F90AA] focus:border-[#FFC42E]"
        />
        <Link
          href={place.city ? `/rentals/join?plan=network&city=${encodeURIComponent(city.trim())}` : "/rentals/join?plan=network"}
          data-cta="city"
          className="flex min-h-14 items-center justify-center rounded-xl bg-[#FFC42E] px-7 text-xl font-extrabold text-[#0E1A2B] hover:bg-[#FFD35C] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#FFC42E]/40"
        >
          Claim {place.city ? titleCase(place.city) : "your city"}
        </Link>
      </div>

      {/* The address bar: the product, named after the visitor's city */}
      <div className="mt-6 overflow-hidden rounded-2xl border-2 border-[#2A3D5E] bg-[#0A1422]" aria-live="polite">
        <div className="flex items-center gap-2 border-b border-[#2A3D5E] px-4 py-2.5">
          <span className="h-3 w-3 rounded-full bg-[#2A3D5E]" />
          <span className="h-3 w-3 rounded-full bg-[#2A3D5E]" />
          <span className="h-3 w-3 rounded-full bg-[#2A3D5E]" />
        </div>
        <div className="px-4 py-5 sm:px-6">
          <p className="break-all text-[22px] font-bold leading-tight tracking-tight text-white sm:text-[34px]">
            <span className="text-[#FFC42E]">{slug}</span>
            <span className="text-[#7F90AA]">.{TOTE_BUSINESS_ROOT_DOMAIN}</span>
          </p>
          <p className="mt-2 text-lg text-[#C3CEDD]">
            {name}: moving totes, delivered and picked up.
          </p>
        </div>
      </div>
    </div>
  );
}
