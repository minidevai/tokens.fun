"use client";

import { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import { usePrivy } from "@privy-io/react-auth";
import { FaXTwitter } from "react-icons/fa6";
import { Trash2, Plus, Loader2, ExternalLink, Megaphone } from "lucide-react";

const TwitterTweetEmbed = dynamic(
  () => import("react-twitter-embed").then((m) => m.TwitterTweetEmbed),
  { ssr: false },
);

interface Announcement {
  id: string;
  url: string;
  platform: "twitter";
  createdAt: string;
}

interface AnnouncementFeedProps {
  tokenAddress: string;
  deployerAddress?: string | null;
  tokenAdmin?: string | null;
}

function timeAgo(dateStr: string): string {
  try {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 30) return `${days}d ago`;
    return `${Math.floor(days / 30)}mo ago`;
  } catch {
    return "";
  }
}

function extractTweetId(url: string): string | null {
  try {
    const match = new URL(url).pathname.match(/\/status\/(\d+)/);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function TwitterEmbed({ url }: { url: string }) {
  const tweetId = extractTweetId(url);
  if (!tweetId) return null;
  return (
    <div className="w-full flex justify-center">
      <div className="w-full max-w-[500px]">
        <TwitterTweetEmbed
          tweetId={tweetId}
          options={{ theme: "dark", dnt: true, align: "center" }}
          placeholder={
            <div className="h-[260px] w-full rounded-2xl bg-white/5 animate-pulse" />
          }
        />
      </div>
    </div>
  );
}

function PostCard({
  item,
  isAdmin,
  onDelete,
}: {
  item: Announcement;
  isAdmin: boolean;
  onDelete: (id: string) => void;
}) {
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="flex flex-col gap-3 py-5 border-b border-border/40 last:border-0 last:pb-0 first:pt-0">
      <div className="flex items-center gap-2">
        <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/40 border border-white/10 text-xs text-muted-foreground font-medium">
          <FaXTwitter className="w-3 h-3 text-white" /> X / Twitter
        </span>
        <span className="text-[11px] text-muted-foreground">
          {timeAgo(item.createdAt)}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="p-1.5 rounded-full hover:bg-background/8 text-muted-foreground hover:text-foreground transition-colors"
            title="Open on X"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          {isAdmin && (
            <button
              onClick={() => {
                setDeleting(true);
                onDelete(item.id);
              }}
              disabled={deleting}
              className="p-1.5 rounded-full hover:bg-red-500/10 text-muted-foreground hover:text-red-400 transition-colors disabled:opacity-40"
              title="Remove"
            >
              {deleting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Trash2 className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>
      <TwitterEmbed url={item.url} />
    </div>
  );
}

function AddPostForm({
  tokenAddress,
  onAdded,
}: {
  tokenAddress: string;
  onAdded: (item: Announcement) => void;
}) {
  const { getAccessToken } = usePrivy();
  const [url, setUrl] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  const reset = () => {
    setOpen(false);
    setUrl("");
    setError("");
    setState("idle");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed) return;
    setState("loading");
    setError("");
    try {
      const token = await getAccessToken();
      const res = await fetch(`/api/v1/coin/${tokenAddress}/announcements`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url: trimmed }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to add.");
        setState("error");
        return;
      }
      onAdded(json.data);
      reset();
    } catch {
      setError("Network error. Try again.");
      setState("error");
    }
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="group flex items-center gap-2 w-full px-4 py-3 rounded-2xl border border-dashed border-border hover:border-primary/40 hover:bg-primary/5 transition-all text-sm text-muted-foreground hover:text-foreground"
      >
        <div className="w-7 h-7 rounded-full bg-gray-100 group-hover:bg-primary/10 flex items-center justify-center transition-colors shrink-0">
          <Plus className="w-4 h-4" />
        </div>
        Pin an X / Twitter post
      </button>
    );
  }

  return (
    <div className="border border-border rounded-2xl p-4 bg-secondary flex flex-col gap-3">
      <p className="text-xs text-muted-foreground">
        Accepts <span className="text-foreground font-medium">twitter.com</span>{" "}
        and <span className="text-foreground font-medium">x.com</span> tweet
        URLs
      </p>
      <input
        type="url"
        value={url}
        autoFocus
        onChange={(e) => {
          setUrl(e.target.value);
          setError("");
          setState("idle");
        }}
        placeholder="https://x.com/user/status/…"
        className="w-full px-3 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-gray-400 transition-colors"
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={state === "loading" || !url.trim()}
          className="flex-1 py-2.5 bg-primary text-white text-sm font-semibold rounded-xl disabled:opacity-40 hover:bg-primary/90 transition-colors"
        >
          {state === "loading" ? (
            <span className="flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" /> Adding…
            </span>
          ) : (
            "Pin post"
          )}
        </button>
        <button
          type="button"
          onClick={reset}
          className="px-4 py-2.5 rounded-xl border border-border text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function AnnouncementFeed({
  tokenAddress,
  deployerAddress,
  tokenAdmin,
}: AnnouncementFeedProps) {
  const { user, authenticated, getAccessToken } = usePrivy();
  const connectedWallet = user?.wallet?.address?.toLowerCase();

  const isAdmin =
    authenticated &&
    !!connectedWallet &&
    (connectedWallet === deployerAddress?.toLowerCase() ||
      connectedWallet === tokenAdmin?.toLowerCase());

  const [items, setItems] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAnnouncements = useCallback(async () => {
    try {
      const res = await fetch(`/api/v1/coin/${tokenAddress}/announcements`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const json = await res.json();
      setItems(json.data ?? []);
    } catch {
      /* silent */
    } finally {
      setLoading(false);
    }
  }, [tokenAddress]);

  useEffect(() => {
    fetchAnnouncements();
  }, [fetchAnnouncements]);

  const handleAdded = (item: Announcement) => setItems((p) => [item, ...p]);

  const handleDelete = async (id: string) => {
    setItems((p) => p.filter((x) => x.id !== id));
    try {
      const token = await getAccessToken();
      await fetch(`/api/v1/coin/${tokenAddress}/announcements/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      fetchAnnouncements();
    }
  };

  return (
    <div className="rounded-[2.25rem] mt-6 border border-border bg-background">
      <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-border/40">
        <div className="flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-muted-foreground" />
          <h3 className="font-semibold text-sm text-foreground">
            Announcements
          </h3>
        </div>
        {items.length > 0 && (
          <span className="text-xs text-muted-foreground">
            {items.length}/20 posts
          </span>
        )}
      </div>

      <div className="px-6 pb-6">
        {isAdmin && items.length < 20 && (
          <div className="pt-5">
            <AddPostForm tokenAddress={tokenAddress} onAdded={handleAdded} />
          </div>
        )}

        {loading ? (
          <div className="flex flex-col pt-5">
            {[0, 1].map((i) => (
              <div
                key={i}
                className="flex flex-col gap-3 py-5 border-b border-border/40 last:border-0"
              >
                <div className="flex items-center gap-2">
                  <div className="h-6 w-24 rounded-full bg-white/5 animate-pulse" />
                  <div className="h-4 w-12 rounded-full bg-white/5 animate-pulse" />
                </div>
                <div className="h-[260px] w-full rounded-2xl bg-white/5 animate-pulse" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <div className="w-12 h-12 rounded-full bg-secondary border border-border flex items-center justify-center">
              <FaXTwitter className="w-5 h-5 text-muted-foreground/50" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-muted-foreground">
                {isAdmin ? "No posts pinned yet" : "No announcements yet"}
              </p>
              <p className="text-xs text-muted-foreground/50 mt-0.5">
                {isAdmin
                  ? "Pin X tweets to keep holders updated"
                  : "Stay tuned for updates from the team"}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col pt-2">
            {items.map((item) => (
              <PostCard
                key={item.id}
                item={item}
                isAdmin={isAdmin}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}

        {isAdmin && items.length >= 20 && (
          <p className="text-xs text-muted-foreground text-center pt-4">
            Max 20 posts reached. Remove one to add more.
          </p>
        )}
      </div>
    </div>
  );
}
