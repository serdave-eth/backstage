import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/database';
import { verifyAuthToken } from '@/lib/auth';
import { setCurrentUserWallet } from '@/lib/rls';
import { pinataClient } from '@/lib/pinata';
import { decryptBuffer, getEncryptionKey } from '@/lib/encryption';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: cid } = await params;

    // Fetch content metadata from database to check if it's a text file
    const content = await prisma.content.findFirst({
      where: {
        ipfs_cid: cid
      }
    });

    if (!content) {
      return NextResponse.json(
        { success: false, error: 'Content not found' },
        { status: 404 }
      );
    }

    // Check if it's a text file
    if (content.file_type !== 'text/plain' && !content.filename.endsWith('.txt')) {
      // For images, return the IPFS URL (handled by existing image endpoint)
      return NextResponse.json(
        { success: false, error: 'This endpoint is for text files only' },
        { status: 400 }
      );
    }

    // Get encryption key
    const encryptionKey = getEncryptionKey();
    if (!encryptionKey) {
      return NextResponse.json(
        { success: false, error: 'Decryption key not configured' },
        { status: 500 }
      );
    }

    // Fetch the encrypted file from IPFS using authenticated Pinata client
    const arrayBuffer = await pinataClient.fetchFile(cid);
    
    // Get the encrypted buffer
    const encryptedBuffer = Buffer.from(arrayBuffer);
    
    // Decrypt the content
    const decryptedBuffer = decryptBuffer(encryptedBuffer, encryptionKey);
    
    // Convert buffer to text
    const textContent = decryptedBuffer.toString('utf-8');

    // Return the decrypted text content
    return new NextResponse(textContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
      }
    });

  } catch (error) {
    console.error('Get content error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to fetch content' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const primaryWalletAddress = await verifyAuthToken(request);

    if (!primaryWalletAddress) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // Set RLS context for the authenticated user
    await setCurrentUserWallet(prisma, primaryWalletAddress);

    const { id: contentId } = await params;

    // Check if content exists and belongs to the authenticated user
    // RLS policy will automatically filter to user's own content
    const content = await prisma.content.findFirst({
      where: {
        id: contentId,
        // user_wallet_address filter now handled by RLS policy
        user_wallet_address: primaryWalletAddress
      }
    });

    if (!content) {
      return NextResponse.json(
        { success: false, error: 'Content not found or access denied' },
        { status: 404 }
      );
    }

    // Delete the content - RLS policy ensures only user's own content can be deleted
    await prisma.content.delete({
      where: {
        id: contentId
      }
    });

    return NextResponse.json({
      success: true,
      message: 'Content deleted successfully'
    });

  } catch (error) {
    console.error('Delete content error:', error);
    return NextResponse.json(
      { success: false, error: 'Failed to delete content' },
      { status: 500 }
    );
  }
}
