import { env } from "../../config/env";
import { Listing } from "../listings/listing.model";

const FAQ = `Bechedaw is a community marketplace for pre-owned goods (all prices in BDT).
- How to buy: Browse Listings -> open a listing -> click Buy Now to create an order -> complete checkout -> track status (pending -> confirmed -> shipped -> delivered).
- Payment method: Checkout supports Stripe-based payment verification; prices are verified server-side (never trust frontend price).
- Admin protection & security: Public listings require admin approval before going live; role/ownership guards protect actions; orders and payments are verified on the server.
- Selling: Register with Sell intent -> submit seller application -> wait for admin approval -> create listings.`;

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

function conditionNote(condition?: string, rating?: number): string {
  const c = String(condition || "").toLowerCase();
  const ratingText = rating && rating > 0 ? ` (${rating.toFixed(1)}★)` : "";
  if (c === "new") return `Brand new condition${ratingText} — lowest risk.`;
  if (c === "like-new") return `Like-new condition${ratingText} — usually reliable, still inspect photos.`;
  if (c === "good") return `Used/good condition${ratingText} — ask seller for recent photos & battery/wear check.`;
  return `Check seller details & listing photos before ordering${ratingText}.`;
}

function answerNonProductIntent(query: string): string | null {
  const q = query.toLowerCase();

  if (/(how to buy|buy|order|checkout|deliver|delivered|track)/.test(q)) {
    return [
      "How to buy on Bechedaw.com:",
      "1. Open a listing and click Buy Now to create an order.",
      "2. Proceed to Checkout and complete payment.",
      "3. Track your order flow: pending -> confirmed -> shipped -> delivered (cancelled/refunded if applicable).",
    ].join("\n");
  }

  if (/(payment|pay|stripe|method|card|bdt|refund)/.test(q)) {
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
  const tokens = q.split(/\s+/).filter((t) => t.length > 1 && !["under", "below", "k"].includes(t));

  let filtered = listings;
  if (budget !== null) {
    const withinBudget = listings.filter((l) => Number(l.price) <= budget);
    if (withinBudget.length) filtered = withinBudget;
  }

  const picks = filtered
    .filter((l) =>
      tokens.some((tok) =>
        [l.title, l.description, l.location, l.condition].some((v) =>
          String(v || "").toLowerCase().includes(tok)
        )
      )
    )
    .slice(0, 3);

  const chosen = picks.length ? picks : filtered.slice(0, 3);
  if (!chosen.length) {
    return "No approved listings matched your filter right now. Try adjusting your price or location filter on Browse Listings.";
  }

  const lines = chosen.map((l) => {
    const rating = Number(l.averageRating ?? l.rating ?? 0);
    const note = conditionNote(l.condition, rating);
    return `- ${l.title} (${Number(l.price).toLocaleString("en-BD")} BDT, ${l.condition}, ${l.location})\n  ${note}\n  /listings/${l._id}`;
  });

  const header = asksQuality
    ? "Here is a quick quality & value check based on real listing data:"
    : "Here are real Bechedaw listings I found:";

  return `${header}\n${lines.join("\n")}\n\nOpen any listing to inspect full details and reviews.`;
}

export async function chatAssistant(message: string) {
  const intentReply = answerNonProductIntent(message);

  const listings = await Listing.find({ status: "approved" })
    .populate("category", "name")
    .sort({ views: -1, createdAt: -1 })
    .limit(12)
    .lean();

  const budget = parseBudgetMax(message);
  const sortedListings =
    budget !== null
      ? [...listings].sort((a: any, b: any) => {
          const aOk = Number(a.price) <= budget ? 0 : 1;
          const bOk = Number(b.price) <= budget ? 0 : 1;
          return aOk - bOk || Number(a.price) - Number(b.price);
        })
      : listings;

  const context = sortedListings.map((l: any) => ({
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
      reply: localRecommend(message, sortedListings),
      source: "local-fallback",
      listings: intentReply ? [] : context.slice(0, 5),
    };
  }

  const prompt = `You are Bechedaw Assistant for a pre-owned marketplace.
Rules:
- For FAQ / buying / payment (Stripe) / admin security questions, answer directly and accurately from FAQ without forcing listing cards.
- For product/budget/location/quality questions, recommend ONLY from the provided listings with exact /listings/<id> paths.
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
    const rawReply = json?.candidates?.[0]?.content?.parts?.[0]?.text || localRecommend(message, sortedListings);
    const reply = rawReply.replace(/\$\s?([\d,]+(?:\.\d{1,2})?)/g, "$1 BDT");
    return { reply, source: "gemini", listings: intentReply ? [] : context.slice(0, 5) };
  } catch {
    return {
      reply: localRecommend(message, sortedListings),
      source: "local-fallback",
      listings: intentReply ? [] : context.slice(0, 5),
    };
  }
}