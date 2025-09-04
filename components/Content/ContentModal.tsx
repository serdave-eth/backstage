'use client';

import React, { useEffect, useState, useRef } from 'react';
import { X } from 'lucide-react';
import Image from 'next/image';
import { ContentItem } from '@/types';

interface ContentModalProps {
  isOpen: boolean;
  onClose: () => void;
  content: ContentItem | null;
  contentService: {
    buildContentImageUrl: (ipfsCid: string) => string;
  };
}

// Cache for text content to avoid refetching
const textContentCache = new Map<string, string>();

export default function ContentModal({
  isOpen,
  onClose,
  content,
  contentService
}: ContentModalProps) {
  const [textContent, setTextContent] = useState<string>('');
  const [isLoadingText, setIsLoadingText] = useState(false);
  const fetchControllerRef = useRef<AbortController | null>(null);

  const isTextFile = content?.fileType === 'text/plain' || content?.filename?.endsWith('.txt');

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
      return () => document.removeEventListener('keydown', handleEscape);
    }
  }, [isOpen, onClose]);

  // Fetch text content when modal opens with text file
  useEffect(() => {
    const fetchTextContent = async () => {
      if (!isOpen || !content || !isTextFile) return;
      
      // Check cache first
      const cachedContent = textContentCache.get(content.ipfsCid);
      if (cachedContent) {
        setTextContent(cachedContent);
        return;
      }
      
      // Abort previous fetch if exists
      if (fetchControllerRef.current) {
        fetchControllerRef.current.abort();
      }
      
      // Create new abort controller
      fetchControllerRef.current = new AbortController();
      
      setIsLoadingText(true);
      try {
        // Fetch the decrypted content from the optimized text API
        const response = await fetch(`/api/decrypt-text/${content.ipfsCid}`, {
          signal: fetchControllerRef.current.signal
        });
        
        if (response.ok) {
          const text = await response.text();
          // Cache the content
          textContentCache.set(content.ipfsCid, text);
          setTextContent(text);
        } else {
          setTextContent('Failed to load text content.');
        }
      } catch (error) {
        if (error instanceof Error && error.name !== 'AbortError') {
          console.error('Error fetching text content:', error);
          setTextContent('Error loading text content.');
        }
      } finally {
        setIsLoadingText(false);
      }
    };

    fetchTextContent();
    
    // Cleanup function
    return () => {
      if (fetchControllerRef.current) {
        fetchControllerRef.current.abort();
      }
    };
  }, [isOpen, content, isTextFile]);

  // Clear text content when modal closes
  useEffect(() => {
    if (!isOpen) {
      setTextContent('');
    }
  }, [isOpen]);

  if (!isOpen || !content) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
        onClick={onClose}
      />
      
      {/* Modal */}
      <div className="relative bg-white rounded-2xl max-w-[90vw] max-h-[90vh] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-gray-200 bg-white rounded-t-2xl flex-shrink-0">
          <h2 className="text-xl font-semibold text-black truncate pr-4">
            {content.filename}
          </h2>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors flex-shrink-0"
          >
            <X className="w-5 h-5 text-gray-600" />
          </button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto overflow-x-hidden">
          {isTextFile ? (
            // Text Content Display
            <div className="p-6 min-h-[400px] max-w-4xl mx-auto">
              {isLoadingText ? (
                <div className="flex items-center justify-center h-64">
                  <div className="text-center">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-gray-600 mb-2"></div>
                    <p className="text-gray-600">Loading text content...</p>
                  </div>
                </div>
              ) : (
                <div className="prose prose-gray max-w-none">
                  <pre className="whitespace-pre-wrap font-sans text-gray-800 leading-relaxed">
                    {textContent}
                  </pre>
                </div>
              )}
            </div>
          ) : (
            // Image Content Display
            <Image
              src={contentService.buildContentImageUrl(content.ipfsCid)}
              alt={content.filename}
              width={800}
              height={600}
              className="max-w-[90vw] max-h-[calc(90vh-80px)] w-auto h-auto object-contain"
              onError={(e) => {
                const target = e.target as HTMLImageElement;
                target.onerror = null; // Prevent infinite loop
                target.style.display = 'none';
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// Prefetch function that can be called from parent components
export function prefetchTextContent(content: ContentItem | null) {
  if (!content || textContentCache.has(content.ipfsCid)) return;
  
  const isTextFile = content?.fileType === 'text/plain' || content?.filename?.endsWith('.txt');
  if (!isTextFile) return;
  
  // Prefetch in background
  fetch(`/api/decrypt-text/${content.ipfsCid}`)
    .then(response => {
      if (response.ok) {
        return response.text();
      }
      throw new Error('Failed to prefetch');
    })
    .then(text => {
      textContentCache.set(content.ipfsCid, text);
    })
    .catch(error => {
      console.error('Prefetch error:', error);
    });
}