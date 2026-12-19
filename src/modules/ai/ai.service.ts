import { env } from "../../config/env";
import { Listing } from "../listings/listing.model";

const FAQ = `Bechedaw is a community marketplace for pre-owned goods.
- To buy: browse listings, open a listing, place an order and pay.
- To sell: register with Sell intent, submit seller application, wait for admin approval, then create listings.
- Listings require admin approval before appearing publicly.
- Payments are verified server-side; never trust frontend price.`;

function localRecommend(query: string, listings: any[]) {
  const q = query.toLowerCase();
  const picks = listings.filter((l) => [l.title, l.description, l.location, l.condition].some((v) => String(v).toLowerCase().includes(q.split(" ")[0] || ""))).slice(0, 3);
  const items = (picks.length ? picks : listings.slice(0, 3)).map((l) =>
    `- ${l.title} ($${l.price}, ${l.condition}, ${l.location}) /listings/${l._id}`
  );
  return `Here are real Bechedaw listings I found:\n${items.join("\n") || "- No approved listings available right now."}\n\nTip: You can filter by category, price, condition, and location on Browse Listings.`;
}

export async function chatAssistant(message: string) {
  // Pull real listings from DB only.
  const listings = await Listing.find({ status: "approved" })
    .populate("category", "name")
    .sort({ views: -1, createdAt: -1 })
    .limit(12)
    .lean();

  const context = listings.map((l: any) => ({
    id: String(l._id),
    title: l.title,
    price: l.price,
    condition: l.condition,
    location: l.location,
    category: l.category?.name,
    url: `/listings/${l._id}`,
  }));

  if (!env.GEMINI_API_KEY) {
    return { reply: localRecommend(message, listings), source: "local-fallback", listings: context.slice(0, 5) };
  }

  const prompt = `You are Bechedaw Assistant for a pre-owned marketplace.
Rules:
- Recommend ONLY from the provided listings. Never invent items, prices, or availability.
- If no listing fits, say so and suggest filters.
- Answer platform FAQs using the FAQ.
- Keep answers concise and helpful.
FAQ:\n${FAQ}\n
Available approved listings JSON:\n${JSON.stringify(context)}\n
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
    const reply = json?.candidates?.[0]?.content?.parts?.[0]?.text || localRecommend(message, listings);
    return { reply, source: "gemini", listings: context.slice(0, 5) };
  } catch (e) {
    return { reply: localRecommend(message, listings), source: "local-fallback", listings: context.slice(0, 5) };
  }
}
