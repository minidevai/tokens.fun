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

   # Clanker Token Creation
   ADMIN_WALLET_ADDRESS=0x...  # Admin wallet for 50% rewards split

   # Cloudinary (for token image uploads - server-side)
   CLOUDINARY_CLOUD_NAME=your_cloud_name
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret
   ```

6. Start the development server  
   `npm run dev`

7. Open the application in your browser  
   `http://localhost:3000`

---

## Tech Choices

### Technology and Tools

- Next.js (App Router) - webpack
- TypeScript
- Tailwind CSS

### Tooling

- ESLint
- Prettier
