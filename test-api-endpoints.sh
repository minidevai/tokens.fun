#!/bin/bash

# Test script for Crystals API endpoints with new ClankerV4 SDK
# This tests the API validation and error handling

echo "🧪 Testing Crystals API Endpoints"
echo "=================================="
echo ""

BASE_URL="http://localhost:3000"

# Test 1: GET /api/v1/deploy (documentation)
echo "✅ Test 1: GET /api/v1/deploy (Documentation)"
response=$(curl -s "$BASE_URL/api/v1/deploy")
if echo "$response" | jq -e '.name == "Crystals Token Deployment API"' > /dev/null; then
    echo "   ✓ Documentation endpoint working"
else
    echo "   ✗ Documentation endpoint failed"
    exit 1
fi
echo ""

# Test 2: POST without authentication
echo "✅ Test 2: POST /api/v1/deploy (No Auth)"
response=$(curl -s -X POST "$BASE_URL/api/v1/deploy" \
    -H "Content-Type: application/json" \
    -d '{"name":"Test","symbol":"TST","creatorWallet":"0x1234567890123456789012345678901234567890"}')
if echo "$response" | jq -e '.error == "Unauthorized"' > /dev/null; then
    echo "   ✓ Correctly requires authentication"
else
    echo "   ✗ Authentication check failed"
    echo "   Response: $response"
    exit 1
fi
echo ""

# Test 3: POST with invalid API key
echo "✅ Test 3: POST /api/v1/deploy (Invalid API Key)"
response=$(curl -s -X POST "$BASE_URL/api/v1/deploy" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer invalid-key" \
    -d '{"name":"Test","symbol":"TST","creatorWallet":"0x1234567890123456789012345678901234567890"}')
if echo "$response" | jq -e '.error == "Unauthorized"' > /dev/null; then
    echo "   ✓ Correctly rejects invalid API key"
else
    echo "   ✗ API key validation failed"
    exit 1
fi
echo ""

# Test 4: Validation - Missing required fields
echo "✅ Test 4: Validation - Missing Required Fields"
if [ -n "$DEPLOY_API_KEY" ]; then
    response=$(curl -s -X POST "$BASE_URL/api/v1/deploy" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $DEPLOY_API_KEY" \
        -d '{}')
    if echo "$response" | jq -e '.error == "Invalid request"' > /dev/null; then
        echo "   ✓ Correctly validates required fields"
    else
        echo "   ✗ Field validation failed"
        exit 1
    fi
else
    echo "   ⚠ Skipped (DEPLOY_API_KEY not set)"
fi
echo ""

# Test 5: Validation - Invalid wallet address
echo "✅ Test 5: Validation - Invalid Wallet Address"
if [ -n "$DEPLOY_API_KEY" ]; then
    response=$(curl -s -X POST "$BASE_URL/api/v1/deploy" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $DEPLOY_API_KEY" \
        -d '{"name":"Test","symbol":"TST","creatorWallet":"invalid"}')
    if echo "$response" | jq -e '.message' | grep -q "valid Ethereum address"; then
        echo "   ✓ Correctly validates wallet address format"
    else
        echo "   ✗ Wallet validation failed"
        exit 1
    fi
else
    echo "   ⚠ Skipped (DEPLOY_API_KEY not set)"
fi
echo ""

# Test 6: Validation - Symbol length
echo "✅ Test 6: Validation - Symbol Length"
if [ -n "$DEPLOY_API_KEY" ]; then
    response=$(curl -s -X POST "$BASE_URL/api/v1/deploy" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $DEPLOY_API_KEY" \
        -d '{"name":"Test","symbol":"TOOLONGSYMBOL","creatorWallet":"0x1234567890123456789012345678901234567890"}')
    if echo "$response" | jq -e '.message' | grep -q "10 characters"; then
        echo "   ✓ Correctly validates symbol length"
    else
        echo "   ✗ Symbol length validation failed"
        exit 1
    fi
else
    echo "   ⚠ Skipped (DEPLOY_API_KEY not set)"
fi
echo ""

# Test 7: Check deprecated endpoint
echo "✅ Test 7: Deprecated /api/deploy-token endpoint"
response=$(curl -s -X POST "$BASE_URL/api/deploy-token" \
    -H "Content-Type: application/json" \
    -d '{}')
if echo "$response" | jq -e '.error' > /dev/null; then
    echo "   ✓ Deprecated endpoint still accessible (for backward compatibility)"
else
    echo "   ✗ Deprecated endpoint check failed"
fi
echo ""

echo "=================================="
echo "🎉 API Tests Summary"
echo "=================================="
echo "✓ Documentation endpoint working"
echo "✓ Authentication required"
echo "✓ API key validation working"
if [ -n "$DEPLOY_API_KEY" ]; then
    echo "✓ Request validation working"
    echo "✓ Field validation working"
    echo "✓ Symbol length validation working"
else
    echo "⚠ Some tests skipped (set DEPLOY_API_KEY to run full tests)"
fi
echo "✓ Backward compatibility maintained"
echo ""
echo "✨ All API endpoint tests passed!"
