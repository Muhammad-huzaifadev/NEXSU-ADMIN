import express from "express";
import path from "path";
import cors from "cors";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { createClient } from "@supabase/supabase-js";
import { Client, GatewayIntentBits, TextChannel, EmbedBuilder } from "discord.js";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// --- SDK Initialization ---

let supabase: any = null;
const getSupabase = () => {
  if (!supabase && process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY) {
    supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY);
  }
  return supabase;
};

let discordClient: Client | null = null;
const getDiscord = async () => {
  if (!discordClient && process.env.DISCORD_BOT_TOKEN) {
    discordClient = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages] });
    await discordClient.login(process.env.DISCORD_BOT_TOKEN);
  }
  return discordClient;
};

// --- API Routes ---

// Fetch all trainees
app.get("/api/trainees", async (req, res) => {
  const sb = getSupabase();
  if (!sb) return res.json([]); // Return empty if not configured
  
  const { data, error } = await sb.from("trainees").select("*").order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

// Update trainee (XP, Rank, etc)
app.post("/api/trainees/update", async (req, res) => {
  const { id, updates, notifyDiscord } = req.body;
  const sb = getSupabase();
  if (!sb) return res.status(400).json({ error: "Supabase not configured" });

  const { data, error } = await sb.from("trainees").update(updates).eq("id", id).select().single();
  
  if (error) return res.status(500).json({ error: error.message });

  // Discord Alert logic
  if (notifyDiscord && process.env.DISCORD_STAFF_CHANNEL_ID) {
    try {
      const client = await getDiscord();
      const channel = await client?.channels.fetch(process.env.DISCORD_STAFF_CHANNEL_ID) as TextChannel;
      if (channel) {
        const embed = new EmbedBuilder()
          .setTitle("🚀 Trainee Milestone Reached")
          .setDescription(`**${data.name}** has reached **100% XP** and is ready for their rank test!`)
          .setColor("#5b4fcf")
          .setTimestamp();
        await channel.send({ embeds: [embed] });
      }
    } catch (err) {
      console.error("Discord Notification Failed:", err);
    }
  }

  res.json(data);
});

// Terminate Trainee
app.delete("/api/trainees/:id", async (req, res) => {
  const sb = getSupabase();
  if (!sb) return res.status(400).json({ error: "Supabase not configured" });

  const { error } = await sb.from("trainees").delete().eq("id", req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

// --- Vite Middleware ---

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

startServer();
