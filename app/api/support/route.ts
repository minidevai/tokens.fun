import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { walletAddress, email, problemDescription, errorDescription } = await req.json();

    const botToken = process.env.DISCORD_BOT_TOKEN;
    const guildId = process.env.DISCORD_GUILD_ID;
    const categoryId = process.env.DISCORD_CATEGORY_ID;
    const ADMIN_ROLE_ID = process.env.ADMIN_ROLE_ID;

    // 1. Create the new ticket channel
    const channelName = `ticket-${walletAddress ? walletAddress.slice(0, 6) : "web"}-${Date.now().toString().slice(-4)}`;
    
    const channelRes = await fetch(`https://discord.com/api/v10/guilds/${guildId}/channels`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: channelName,
        type: 0, // 0 is GUILD_TEXT
        parent_id: categoryId,
      }),
    });

    if (!channelRes.ok) throw new Error("Failed to create Discord channel");
    const channel = await channelRes.json();

    // 2. Send the error report embed into the new channel
    const messageRes = await fetch(`https://discord.com/api/v10/channels/${channel.id}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        content: ADMIN_ROLE_ID ? `<@&${ADMIN_ROLE_ID}>` : "@admin",
        embeds: [
          {
            title: "🚨 New Web Support Ticket",
            color: 0xff4444,
            fields: [
              { name: "Wallet Address", value: walletAddress || "Not Connected", inline: false },
              { name: "Email", value: email || "Not Provided", inline: false },
              { name: "Problem Description", value: problemDescription || "None", inline: false },
              { name: "System Error Log", value: `\`\`\`${errorDescription || "No logs captured"}\`\`\``, inline: false },
            ],
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });

    if (!messageRes.ok) throw new Error("Failed to send message to Discord channel");

    return NextResponse.json({ success: true, channelId: channel.id });
  } catch (error) {
    console.error("Support Ticket Error:", error);
    return NextResponse.json({ error: "Failed to open support ticket" }, { status: 500 });
  }
}