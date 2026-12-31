export interface TagRelation {
  tagId: string;
  type: "related" | "incompatible";
}
export interface Tag {
  id: string;
  name: string;
  aliases: string[];
  relations: TagRelation[];
}
