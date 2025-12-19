# Crystals - The Appcoin Launchpad

## Running the Project Locally

### Setup Instructions

1. Clone the repository  
   `git clone https://github.com/lamak-shahiwala/Crystals.git`

2. Open the project directory

3. Install dependencies  
   `npm install`

4. Create an environment variables file  
   `.env.local`

5. Update the `.env.local` file with the required configuration values:
   ```
   # Privy Authentication
   NEXT_PUBLIC_PRIVY_APP_ID=your_privy_app_id

   # Database (Neon PostgreSQL)
   DATABASE_URL=postgresql://user:password@host/database?sslmode=require

   # Clanker Token Creation (Server-side only)
   ADMIN_WALLET_ADDRESS=0x...  # Admin wallet for 60% rewards split
   ADMIN_PRIVATE_KEY=0x...     # Admin private key for deploying tokens (KEEP SECRET!)

   # Cloudinary (for token image uploads - server-side)
   CLOUDINARY_CLOUD_NAME=your_cloud_name
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret
   ```

6. Push the database schema to Neon:
   ```bash
   npm run db:push
   ```

7. Start the development server  
   `npm run dev`

8. Open the application in your browser  
   `http://localhost:3000`

---

## Features

### Token Trading
- **Uniswap Integration**: Swap ETH for any token on Base network
- **Privy Wallet**: Connect wallet with Privy authentication
- **Auto Network Switching**: Automatically switches to Base network when trading
- **Real-time Quotes**: Get live swap quotes from Uniswap V3

### Token Deployment
- Deploy tokens using Clanker SDK on Base chain
- Store deployed tokens in Neon PostgreSQL database
- Track token creators with Privy authentication

## Tech Choices

### Technology and Tools

- Next.js (App Router) - webpack
- TypeScript
- Tailwind CSS
- Privy (Wallet Authentication)
- Uniswap V3 (Token Swaps on Base)
- Drizzle ORM + Neon PostgreSQL

### Tooling

- ESLint
- Prettier
