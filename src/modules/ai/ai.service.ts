import { env } from "../../config/env";
import { Listing } from "../listings/listing.model";

const FAQ = `Bechedaw is a community marketplace for pre-owned goods (all prices in BDT).
- How to buy: Browse Listings -> open a listing -> click Buy Now to create an order -> complete checkout -> track status (pending -> confirmed -> shipped -> delivered).
- Payment method: Checkout supports Stripe-based payment verification; prices are verified server-side (never trust frontend price).
- Admin protection & security: Public listings require admin approval before going live; role/ownership guards protect actions; orders and payments are verified on the server.
- Selling: Register with Sell intent -> submit seller application -> wait for admin approval -> create listings.`;

// স্পেস ও সিম্বল বাদ দিয়ে তুলনা করার জন্য (যেমন: "i phone 15" == "iphone15")
function normalizeText(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function parseBudgetMax(query: string): number | null {
  const q = query.toLowerCase();
  const match =
    q.match(/(?:under|below|max|upto|up to|<=|<)\s*(\d+(?:\.\d+)?)\s*(k)?/i) ||
    q.match(/(\d+(?:\.\d+)?)\s*(k)?\s*(?:under|below)/i);
  if (!match) return null;
  const num = Number(match[1]);
  if (Number.isNaN(num)) return null;
  return match[2] ? num * 1000 : num;
}

// যেমন: "250 BDT product u have?" থেকে 250 বের করবে
function parseExactPrice(query: string): number | null {
  if (parseBudgetMax(query) !== null) return null;
  const q = query.toLowerCase();
  const match =
    q.match(/\b(\d+(?:\.\d+)?)\s*(k)?\s*(?:bdt|tk|taka)\b/i) ||
    q.match(/\b(?:price|amount)\s*(?:is|of)?\s*(\d+(?:\.\d+)?)\s*(k)?\b/i);
  if (!match) return null;
  const num = Number(match[1]);
  if (Number.isNaN(num)) return null;
  return match[2] ? num * 1000 : num;
}

function isPriceOrBudgetQuery(query: string): boolean {
  return parseBudgetMax(query) !== null || parseExactPrice(query) !== null;
}

function conditionNote(condition?: string, rating?: number): string {
  const c = String(condition || "").toLowerCase();
  const ratingText = rating && rating > 0 ? ` (${rating.toFixed(1)}★)` : "";
  if (c === "new") return `Brand new condition${ratingText} — lowest risk.`;
  if (c === "like-new") return `Like-new condition${ratingText} — usually reliable, still inspect photos.`;
  if (c === "good") return `Used/good condition${ratingText} — ask seller for recent photos & battery/wear check.`;
  return `Check seller details & listing photos before ordering${ratingText}.`;
}

function answerNonProductIntent(query: string): string | null {
  if (isPriceOrBudgetQuery(query)) return null;
  const q = query.toLowerCase();

  if (/(how to buy|buy|order|checkout|deliver|delivered|track)/.test(q)) {
    return [
      "How to buy on Bechedaw.com:",
      "1. Open a listing and click Buy Now to create an order.",
      "2. Proceed to Checkout and complete payment.",
      "3. Track your order flow: pending -> confirmed -> shipped -> delivered (cancelled/refunded if applicable).",
    ].join("\n");
  }

  if (/(payment|pay|stripe|method|card|refund)/.test(q)) {
    return [
      "Payment method & billing on Bechedaw.com:",
      "- Active flow uses Stripe-based checkout/verification with all prices in BDT.",
      "- Final pricing and payment confirmation are verified server-side (frontend price is never trusted).",
    ].join("\n");
  }

  if (/(admin|security|protected|safe|scam|verify|approval|guard)/.test(q)) {
    return [
      "Admin protection & security:",
      "- Listings go through admin approval before appearing publicly.",
      "- Role & ownership guards block unauthorized actions (e.g., buying your own listing).",
      "- Orders and payments are validated server-side, and historical records stay protected.",
    ].join("\n");
  }

  if (/(sell|seller|create listing|apply)/.test(q)) {
    return [
      "How to sell on Bechedaw.com:",
      "1. Register with Sell intent and submit a seller application.",
      "2. Wait for admin approval.",
      "3. Create listings from Seller Dashboard -> My Listings.",
    ].join("\n");
  }

  return null;
}

function localRecommend(query: string, listings: any[]) {
  const intentReply = answerNonProductIntent(query);
  if (intentReply) return intentReply;

  const q = query.toLowerCase();
  const asksQuality = /(good|bad|worth|quality|reliable|safe|recommend|best|review)/.test(q);
  const budget = parseBudgetMax(query);
  const exactPrice = parseExactPrice(query);

  const stopWords = new Set([
    "under", "below", "bdt", "tk", "taka", "k", "max", "upto", "up", "to",
    "listings", "listing", "product", "products", "item", "items",
    "is", "there", "any", "do", "you", "u", "have", "me", "show", "find",
    "in", "for", "a", "an", "the", "of", "on", "at", "with", "about", "please",
  ]);

  const tokens = q
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !stopWords.has(t));

  let filtered = listings;
  let header = asksQuality
    ? "Here is a quick quality & value check based on real listing data:"
    : "Here are real Bechedaw listings I found:";

  // ১. এক্সাক্ট প্রাইস ম্যাচ (যেমন: "250 BDT product u have?")
  if (exactPrice !== null) {
    const exactMatches = listings.filter((l) => Number(l.price) === exactPrice);
    if (exactMatches.length) {
      filtered = exactMatches;
      header = `Approved listings priced at ${exactPrice.toLocaleString("en-BD")} BDT (${exactMatches.length} found):`;
    } else {
      return `No approved listing is priced at exactly ${exactPrice.toLocaleString("en-BD")} BDT right now.`;
    }
  }
  // ২. বাজেট/আন্ডার ম্যাচ (যেমন: "Under 5k BDT")
  else if (budget !== null) {
    filtered = listings.filter((l) => Number(l.price) <= budget);
    if (!filtered.length) {
      return `No approved listings found under ${budget.toLocaleString("en-BD")} BDT right now. Try browsing all listings.`;
    }
    header = `Approved listings under ${budget.toLocaleString("en-BD")} BDT (${filtered.length} found):`;
  }

  // ৩. স্পেস-ফ্রি স্মার্ট সার্চ ("iphone" দিলেও "i phone 15" পাবে)
  const picks = tokens.length
    ? filtered.filter((l) => {
        const rawCombined = [
          l.title,
          l.description,
          l.location,
          l.condition,
          l.category?.name,
        ]
          .join(" ")
          .toLowerCase();
        const normalizedCombined = normalizeText(rawCombined);

        return tokens.some((tok) => {
          const normTok = normalizeText(tok);
          return rawCombined.includes(tok) || (normTok.length > 1 && normalizedCombined.includes(normTok));
        });
      })
    : filtered;

  if (tokens.length > 0 && picks.length === 0 && budget === null && exactPrice === null) {
    return `No approved listings matched "${tokens.join(" ")}" right now. Try another keyword or browse all listings.`;
  }

  const chosen = (picks.length ? picks : filtered).slice(0, budget !== null || exactPrice !== null ? 10 : 5);

  const lines = chosen.map((l) => {
    const rating = Number(l.averageRating ?? l.rating ?? 0);
    const note = conditionNote(l.condition, rating);
    return `- ${l.title} (${Number(l.price).toLocaleString("en-BD")} BDT, ${l.condition}, ${l.location})\n  ${note}\n  /listings/${l._id}`;
  });

  return `${header}\n${lines.join("\n")}\n\nOpen any listing to inspect full details and reviews.`;
}

export async function chatAssistant(message: string) {
  const intentReply = answerNonProductIntent(message);

  // সব approved প্রোডাক্ট আনা হচ্ছে যাতে কোনো প্রোডাক্ট সার্চ মিস না হয়
  const listings = await Listing.find({ status: "approved" })
    .populate("category", "name")
    .sort({ price: 1, views: -1, createdAt: -1 })
    .limit(50)
    .lean();

  const budget = parseBudgetMax(message);
  const exactPrice = parseExactPrice(message);

  let contextListings = listings;
  if (exactPrice !== null) {
    const exact = listings.filter((l: any) => Number(l.price) === exactPrice);
    if (exact.length) contextListings = exact;
  } else if (budget !== null) {
    contextListings = listings.filter((l: any) => Number(l.price) <= budget);
  }

  const context = contextListings.map((l: any) => ({
    id: String(l._id),
    title: l.title,
    price: l.price,
    priceFormatted: `${Number(l.price).toLocaleString("en-BD")} BDT`,
    condition: l.condition,
    location: l.location,
    category: l.category?.name,
    rating: Number(l.averageRating ?? l.rating ?? 0),
    qualityNote: conditionNote(l.condition, Number(l.averageRating ?? l.rating ?? 0)),
    url: `/listings/${l._id}`,
  }));

  if (!env.GEMINI_API_KEY) {
    return {
      reply: localRecommend(message, listings),
      source: "local-fallback",
      listings: intentReply ? [] : context.slice(0, 5),
    };
  }

  const prompt = `You are Bechedaw Assistant for a pre-owned marketplace.
Rules:
- Treat spaced/unspaced names as matches (e.g., "iphone" matches "i phone 15").
- If the user asks for an exact price (like "250 BDT product u have?") or a budget filter (like "Under 5k BDT"), list ONLY matching approved listings from context with BDT prices and /listings/<id> paths.
- For FAQ / buying / payment (Stripe) / admin security questions, answer directly and accurately from FAQ without forcing listing cards.
- ALWAYS display prices in BDT (e.g., "15,000 BDT"). NEVER use "$" or "USD".
- When users ask if a product is good/bad/worth it, give a concise, honest assessment using condition, rating, and price.
- Keep answers concise and helpful.
FAQ:
${FAQ}

Available approved listings JSON:
${JSON.stringify(context)}

User message: ${message}`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent?key=${env.GEMINI_API_KEY}`;
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    if (!r.ok) throw new Error(`Gemini error ${r.status}`);
    const json: any = await r.json();
    const rawReply = json?.candidates?.[0]?.content?.parts?.[0]?.text || localRecommend(message, listings);
    const reply = rawReply.replace(/\$\s?([\d,]+(?:\.\d{1,2})?)/g, "$1 BDT");
    return { reply, source: "gemini", listings: intentReply ? [] : context.slice(0, 5) };
  } catch {
    return {
      reply: localRecommend(message, listings),
      source: "local-fallback",
      listings: intentReply ? [] : context.slice(0, 5),
    };
  }
}