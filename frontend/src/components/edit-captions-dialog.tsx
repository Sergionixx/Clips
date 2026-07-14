"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Edit2 } from "lucide-react";
import { toast } from "sonner";

interface EditCaptionsDialogProps {
  taskId: string;
  clipId: string;
  initialText: string;
  onSuccess: () => void;
}

export function EditCaptionsDialog({
  taskId,
  clipId,
  initialText,
  onSuccess,
}: EditCaptionsDialogProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(initialText);
  const [position, setPosition] = useState("bottom");
  const [isLoading, setIsLoading] = useState(false);

  // When dialog opens, reset to initial text
  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen) {
      setText(initialText);
      setPosition("bottom");
    }
    setOpen(newOpen);
  };

  const handleSave = async () => {
    if (!text.trim()) {
      toast.error("Subtitles cannot be empty.");
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(`/api/tasks/${taskId}/clips/${clipId}/captions`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          caption_text: text,
          position: position,
          highlight_words: [],
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to update captions");
      }

      toast.success("Captions updated and clip is regenerating!");
      setOpen(false);
      onSuccess();
    } catch (error) {
      console.error(error);
      toast.error("An error occurred while updating captions.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <Edit2 className="w-4 h-4" />
          Edit Subtitles
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Edit Subtitles</DialogTitle>
          <DialogDescription>
            Fix any transcription errors below. The clip will be regenerated with the new subtitles.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">Subtitle Text</label>
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="min-h-[150px] font-mono text-sm"
              placeholder="Enter the correct subtitles here..."
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Position</label>
            <Select value={position} onValueChange={setPosition}>
              <SelectTrigger>
                <SelectValue placeholder="Select position" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="top">Top</SelectItem>
                <SelectItem value="middle">Middle</SelectItem>
                <SelectItem value="bottom">Bottom</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isLoading}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={isLoading || text === initialText}>
            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save & Regenerate
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
