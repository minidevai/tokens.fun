import { NextResponse } from 'next/server';

export async function GET() {
  return NextResponse.json({
    privyAppId: process.env.NEXT_PUBLIC_PRIVY_APP_ID,
    privyAppIdExists: !!process.env.NEXT_PUBLIC_PRIVY_APP_ID,
    allEnvKeys: Object.keys(process.env).filter(key => key.includes('PRIVY')),
  });
}
