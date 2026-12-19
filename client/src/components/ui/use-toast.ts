// The toaster listens to the store in hooks/use-toast. This path is kept so
// existing imports share that one store; a second copy here meant toasts never showed.
export { useToast, toast } from "@/hooks/use-toast";
