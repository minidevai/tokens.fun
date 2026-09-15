import { ethers } from "ethers";
const provider=new ethers.providers.StaticJsonRpcProvider("https://mainnet.base.org",8453);
const SV="0xa3c0c9b65bad0b08107aa264b0f3db444b867a71";
const USDC="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const WETH="0x4200000000000000000000000000000000000006";
const ZERO="0x0000000000000000000000000000000000000000";
const svAbi=["function getSlot0(bytes32) view returns (uint160 sqrtPriceX96,int24 tick,uint24 protocolFee,uint24 lpFee)","function getLiquidity(bytes32) view returns (uint128)"];
const sv=new ethers.Contract(SV,svAbi,provider);
function pid(c0,c1,fee,ts,hooks){const [a,b]=c0.toLowerCase()<c1.toLowerCase()?[c0,c1]:[c1,c0];return ethers.utils.keccak256(ethers.utils.defaultAbiCoder.encode(["address","address","uint24","int24","address"],[a.toLowerCase(),b.toLowerCase(),fee,ts,hooks.toLowerCase()]));}
const stocks={TSLAc:"0xb2000000000000000000001e800a7f5189430cd0",GOOGLc:"0xb2000000000000000000002d0ba3164cc74f58b7",AMZNc:"0xb200000000000000000000d9192b6b456483c2e8"};
// wide fee/ts sweep (hundredths-of-bip). include tiny tiers seen on aerodrome-style + standard v4
const combos=[[100,1],[100,2],[500,10],[3000,60],[9900,99],[10000,100],[10000,200],[2500,50],[5000,100],[170,2],[300,6],[30,1],[8388608,200]];
for(const [sym,addr] of Object.entries(stocks)){
  console.log(`\n=== ${sym} ${addr} ===`);
  let any=false;
  for(const quote of [["USDC",USDC],["WETH",WETH]]){
    for(const [fee,ts] of combos){
      const id=pid(addr,quote[1],fee,ts,ZERO);
      try{
        const s=await sv.getSlot0(id);
        if(!ethers.BigNumber.from(s.sqrtPriceX96).isZero()){
          const liq=await sv.getLiquidity(id);
          if(liq.gt(0)){ console.log(`  ${quote[0]} fee=${fee} ts=${ts} liq=${liq.toString()}`); any=true; }
        }
      }catch{}
    }
  }
  if(!any) console.log("  no hookless v4 pool with liquidity (USDC or WETH) at swept params");
}
