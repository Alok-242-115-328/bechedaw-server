import { env } from "../../config/env";
import { Listing } from "../listings/listing.model";

const FAQ = `Bechedaw is a community marketplace for pre-owned goods.
- To buy: browse listings, open a listing, place an order and pay.
- To sell: register with Sell intent, submit seller application, wait for admin approval, then create listings.
- Listings require admin approval before appearing publicly.
- Payments are verified server-side; never trust frontend price.
- All prices on Bechedaw are in BDT (Bangladeshi Taka).`;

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

function localRecommend(query: string, listings: any[]) {
  const q = query.toLowerCase();
  const asksQuality = /(good|bad|worth|quality|reliable|safe|recommend|best)/i.test(q);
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
      listings: context.slice(0, 5),
    };
  }

  const prompt = `You are Bechedaw Assistant for a pre-owned marketplace.
Rules:
- Recommend ONLY from the provided listings. Never invent items, prices, or availability.
- ALWAYS display prices in BDT (e.g., "15,000 BDT"). NEVER use "$" or "USD".
- When users ask if a product is good/bad/worth it, give a concise, honest assessment using condition, rating, and price—and advise checking photos/seller details.
- Include exact listing paths like /listings/<id> when mentioning products.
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
    return { reply, source: "gemini", listings: context.slice(0, 5) };
  } catch {
    return {
      reply: localRecommend(message, sortedListings),
      source: "local-fallback",
      listings: context.slice(0, 5),
    };
  }
}