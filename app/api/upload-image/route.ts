import { NextRequest, NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { verifyPrivyToken } from "@/lib/auth/verifyPrivyToken";

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Simple rate limiting for uploads (in-memory, resets on server restart)
const uploadRateLimit = new Map<string, { count: number; resetAt: number }>();
const MAX_UPLOADS_PER_HOUR = 10;

function getClientIp(request: NextRequest): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() 
    || request.headers.get("x-real-ip") 
    || "unknown";
}

export async function POST(request: NextRequest) {
  try {
    // Authentication
    const verifiedUser = await verifyPrivyToken(request.headers.get("authorization"));
    if (!verifiedUser) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    // Rate limiting
    const clientIp = getClientIp(request);
    const now = Date.now();
    const rateData = uploadRateLimit.get(clientIp);
    
    if (rateData) {
      if (now < rateData.resetAt) {
        if (rateData.count >= MAX_UPLOADS_PER_HOUR) {
          return NextResponse.json(
            { error: "Rate limit exceeded. Please try again later." },
            { status: 429 }
          );
        }
        rateData.count++;
      } else {
        uploadRateLimit.set(clientIp, { count: 1, resetAt: now + 3600000 });
      }
    } else {
      uploadRateLimit.set(clientIp, { count: 1, resetAt: now + 3600000 });
    }

    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    // Validate file type - only allow specific image types
    const allowedTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: "File must be an image (JPEG, PNG, GIF, or WebP)" },
        { status: 400 }
      );
    }

    // Validate file size (max 5MB - reduced from 10MB)
    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File size must be less than 5MB" },
        { status: 400 }
      );
    }

    // Convert file to buffer
    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Upload to Cloudinary
    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        {
          folder: "tokens-tokens",
          public_id: `token-${Date.now()}`,
          transformation: [
            { width: 256, height: 256, crop: "fill" },
            { quality: "auto" },
          ],
        },
        (error, result) => {
          if (error) reject(error);
          else resolve(result);
        }
      ).end(buffer);
    });

    return NextResponse.json({
      success: true,
      url: (result as any).secure_url,
      publicId: (result as any).public_id,
    });
  } catch (error) {
    console.error("Image upload error:", error);
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Upload failed",
      },
      { status: 500 }
    );
  }
}
