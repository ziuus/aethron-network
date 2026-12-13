#!/usr/bin/env bash
# Aethron Network Rebranding Script
# Systematically updates all user-facing branding from SupplyChain Sentinel to Aethron Network

set -euo pipefail

echo "🎨 Aethron Network Rebranding"
echo "=============================="
echo ""

# Package.json updates
echo "📦 Updating package metadata..."
sed -i 's/"name": "supplychain-recovery-platform"/"name": "aethron-network"/g' package.json
sed -i 's/"SupplyChain Sentinel"/"Aethron Network"/g' package.json
sed -i 's/"Supply Chain Sentinel"/"Aethron Network"/g' package.json

# README and documentation
echo "📝 Updating documentation..."
find . -type f \( -name "README.md" -o -name "*.md" \) -not -path "*/node_modules/*" -not -path "*/.git/*" -exec sed -i 's/SupplyChain Sentinel/Aethron Network/g' {} \;
find . -type f \( -name "README.md" -o -name "*.md" \) -not -path "*/node_modules/*" -not -path "*/.git/*" -exec sed -i 's/Supply Chain Sentinel/Aethron Network/g' {} \;
find . -type f \( -name "README.md" -o -name "*.md" \) -not -path "*/node_modules/*" -not -path "*/.git/*" -exec sed -i 's/supplychain-sentinel/aethron-network/g' {} \;

# Web application metadata
echo "🌐 Updating web app metadata..."
sed -i 's/<title>Sentinel<\/title>/<title>Aethron Network<\/title>/g' apps/web/index.html 2>/dev/null || true

# Native app metadata
echo "📱 Updating native app metadata..."
if [ -f "apps/native/app.json" ]; then
  sed -i 's/"name": "Sentinel"/"name": "Aethron"/g' apps/native/app.json
  sed -i 's/"slug": "sentinel"/"slug": "aethron"/g' apps/native/app.json
fi

# UI components - Partial updates (preserve internal storage keys)
echo "🎨 Updating UI branding..."
# Update visual branding in components but preserve storage keys for compatibility

echo "✅ Core rebranding complete"
echo ""
echo "⚠️  Manual verification required for:"
echo "   - LoginScreen logo and text"
echo "   - Desktop wordmark"
echo "   - Driver view branding"
echo "   - Submission artifacts"
echo "   - PowerPoint presentation"
echo ""
echo "🔍 Review changes with: git diff"
