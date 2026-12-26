import { env } from "../../config/env";
import { Listing } from "../listings/listing.model";
import { User } from "../users/user.model";

const DEVELOPER_INFO = `Bechedaw.com was designed and developed by Alok Talukder, a Full-Stack Web Engineer specializing in Next.js, TypeScript, Express, and MongoDB.`;

const FAQ = `Bechedaw is a community marketplace for pre-owned goods (all prices in BDT).
- Developer: ${DEVELOPER_INFO}
- How to buy: Browse Listings -> open a listing -> click Buy Now to create an order -> complete checkout -> track status (pending -> confirmed -> shipped -> delivered).
- Payment method: Checkout supports Stripe-based payment verification; prices are verified server-side (never trust frontend price).
- Admin protection & security: Public listings require admin approval before going live; role/ownership guards protect actions; orders and payments are verified on the server.
- Selling: Register with Sell intent -> submit seller application -> wait for admin approval -> create listings.`;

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

async function getAdminContactReply(): Promise<string> {
  try {
    const admins = await User.find({ role: "admin" })
      .select("name email phone phoneNumber mobile")
      .limit(3)
      .lean();

    if (!admins.length) {
      return "Certainly, Sir. Admin contact details are currently managed internally. Please use our Help Center or contact support through the platform.";
    }

    const lines = admins.map((a: any) => {
      const name = a.name || "Platform Admin";
      const phone = a.phone || a.phoneNumber || a.mobile;
      const email = a.email;
      const contactParts = [
        phone ? `Phone: ${phone}` : null,
        email ? `Email: ${email}` : null,
      ].filter(Boolean);
      return `- ${name}${contactParts.length ? ` (${contactParts.join(", ")})` : ""}`;
    });

    return [
      "Certainly, Sir! Here are our official Admin contact details:",
      ...lines,
      "",
      "For your safety, all listings require admin approval and all payments are verified server-side.",
    ].join("\n");
  } catch {
    return "I am sorry, Sir. I could not fetch the admin profile details right now. Please try again in a moment.";
  }
}

async function answerNonProductIntent(query: string): Promise<string | null> {
  if (isPriceOrBudgetQuery(query)) return null;
  const q = query.toLowerCase().trim();

  // গ্রিটিংস
  if (/^(hi|hello|hey|assalamu|salam|good morning|good evening|good afternoon)\b/.test(q)) {
    return "Good day, Sir! How may I help you today? You can ask me about available products, prices in BDT, buying steps, payment methods, or our admin/developer details.";
  }

  // ডেভেলপার ইনফো
  if (/(developer|who made|who built|creator|programmer|owner of code|made this website)/.test(q)) {
    return `Certainly, Sir! ${DEVELOPER_INFO}\nIf you have any technical feedback or questions, feel free to let me know.`;
  }

  // অ্যাডমিনের নাম ও নাম্বার / কন্টাক্ট
  if (/(who is.*admin|admin.*name|admin.*number|admin.*phone|admin.*contact|how.*admin|contact.*admin)/.test(q)) {
    return getAdminContactReply();
  }

  // অ্যাডমিন সিকিউরিটি
  if (/(admin|security|protected|safe|scam|verify|approval|guard)/.test(q)) {
    return [
      "Certainly, Sir! Here is how Bechedaw.com keeps you protected:",
      "- Every listing goes through admin approval before appearing publicly.",
      "- Role & ownership guards block unauthorized actions (e.g., buying your own listing).",
      "- Orders and payments are validated server-side, keeping all records secure.",
    ].join("\n");
  }

  // কেনার নিয়ম
  if (/(how to buy|buy|order|checkout|deliver|delivered|track)/.test(q)) {
    return [
      "Certainly, Sir! Here is how you can buy on Bechedaw.com:",
      "1. Open a listing and click Buy Now to create an order.",
      "2. Proceed to Checkout and complete payment.",
      "3. Track your order status: pending -> confirmed -> shipped -> delivered.",
    ].join("\n");
  }

  // পেমেন্ট মেথড
  if (/(payment|pay|stripe|method|card|refund)/.test(q)) {
    return [
      "Certainly, Sir! Here are our payment & billing details:",
      "- We use Stripe-based checkout and verification with all prices in BDT.",
      "- Final pricing and payment confirmation are verified securely on the server.",
    ].join("\n");
  }

  // বিক্রি করার নিয়ম
  if (/(sell|seller|create listing|apply)/.test(q)) {
    return [
      "Certainly, Sir! To sell on Bechedaw.com:",
      "1. Register with Sell intent and submit a seller application.",
      "2. Wait for admin approval.",
      "3. Create listings from Seller Dashboard -> My Listings.",
    ].join("\n");
  }

  return null;
}

function localRecommend(query: string, listings: any[]) {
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
    ? "Certainly, Sir! Here is a quick quality & value check based on real listing data:"
    : "Certainly, Sir! Here are the matching Bechedaw listings I found:";

  if (exactPrice !== null) {
    const exactMatches = listings.filter((l) => Number(l.price) === exactPrice);
    if (exactMatches.length) {
      filtered = exactMatches;
      header = `Certainly, Sir! Approved listings priced at ${exactPrice.toLocaleString("en-BD")} BDT (${exactMatches.length} found):`;
    } else {
      return `I am sorry, Sir. At this time, there is no approved product priced at ${exactPrice.toLocaleString("en-BD")} BDT on our website. Please try another price range or browse all listings.`;
    }
  } else if (budget !== null) {
    filtered = listings.filter((l) => Number(l.price) <= budget);
    if (!filtered.length) {
      return `I am sorry, Sir. At this time, there are no approved products under ${budget.toLocaleString("en-BD")} BDT on our website. Please try a higher budget or browse all listings.`;
    }
    header = `Certainly, Sir! Approved listings under ${budget.toLocaleString("en-BD")} BDT (${filtered.length} found):`;
  }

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
    return `I am sorry, Sir. At this time, this type of product ("${tokens.join(" ")}") is not available on our website. Please try another keyword or browse our available listings.`;
  }

  const chosen = (picks.length ? picks : filtered).slice(0, budget !== null || exactPrice !== null ? 10 : 5);

  const lines = chosen.map((l) => {
    const rating = Number(l.averageRating ?? l.rating ?? 0);
    const note = conditionNote(l.condition, rating);
    return `- ${l.title} (${Number(l.price).toLocaleString("en-BD")} BDT, ${l.condition}, ${l.location})\n  ${note}\n  /listings/${l._id}`;
  });

  return `${header}\n${lines.join("\n")}\n\nPlease click any listing to inspect full details and reviews, Sir.`;
}

export async function chatAssistant(message: string) {
  const intentReply = await answerNonProductIntent(message);
  if (intentReply) {
    return {
      reply: intentReply,
      source: "intent",
      listings: [],
    };
  }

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
      listings: context.slice(0, 5),
    };
  }

  const prompt = `You are a polite, professional Bechedaw Assistant for a pre-owned marketplace.
Tone: Respectful, warm, and concise (address users politely as "Sir" when natural).
Rules:
- If no matching listing exists, politely say: "I am sorry, Sir. At this time, this type of product is not available on our website."
- Treat spaced/unspaced names as matches (e.g., "iphone" matches "i phone 15").
- For exact price or budget queries, list ONLY matching approved listings from context with BDT prices and /listings/<id> paths.
- ALWAYS display prices in BDT (e.g., "15,000 BDT"). NEVER use "$" or "USD".
- When users ask if a product is good/bad/worth it, give a concise, honest assessment using condition, rating, and price.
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
    return { reply, source: "gemini", listings: context.slice(0, 5) };
  } catch {
    return {
      reply: localRecommend(message, listings),
      source: "local-fallback",
      listings: context.slice(0, 5),
    };
  }
}