import { NextRequest, NextResponse } from 'next/server';
import { decryptBuffer, getEncryptionKey } from '@/lib/encryption';
import { pinataClient } from '@/lib/pinata';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ cid: string }> }
) {
  try {
    const resolvedParams = await params;
    const cid = resolvedParams.cid;
    
    if (!cid) {
      return NextResponse.json(
        { error: 'CID is required' },
        { status: 400 }
      );
    }

    const encryptionKey = getEncryptionKey();
    if (!encryptionKey) {
      return NextResponse.json(
        { error: 'Encryption key not configured' },
        { status: 500 }
      );
    }

    // Fetch the encrypted file from IPFS using authenticated Pinata client (same as images)
    const arrayBuffer = await pinataClient.fetchFile(cid);
    
    // Get the encrypted buffer
    const encryptedBuffer = Buffer.from(arrayBuffer);
    
    // Check if this looks like encrypted data (should start with IV)
    if (encryptedBuffer.length < 16) {
      // Return the original buffer as text (for backward compatibility)
      return new NextResponse(encryptedBuffer.toString('utf-8'), {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }
    
    // Decrypt the buffer
    let finalBuffer;
    try {
      const decryptedBuffer = decryptBuffer(encryptedBuffer, encryptionKey);
      finalBuffer = decryptedBuffer;
    } catch {
      // Fallback to original buffer for backward compatibility
      finalBuffer = encryptedBuffer;
    }
    
    // Convert buffer to text and return
    const textContent = finalBuffer.toString('utf-8');
    
    return new NextResponse(textContent, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch (error) {
    console.error('Text decryption error:', error);
    return NextResponse.json(
      { error: `Failed to decrypt text file: ${error instanceof Error ? error.message : 'Unknown error'}` },
      { status: 500 }
    );
  }
}