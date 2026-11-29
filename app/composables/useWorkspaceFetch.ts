/** `useFetch` for a list of the current workspace: empty until loaded, and fetched again when the workspace changes, through its URL. */
export const useWorkspaceFetch = createUseFetch((options) => {
  const { workspaceId } = useWorkspaceApi()
  return {
    default: () => [],
    immediate: options.immediate ?? !!workspaceId.value
  }
})
